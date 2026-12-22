-- Ignore invalid times in old CRM rows without interrupting unrelated deliveries.
create or replace function private.krug_reminder_slot(b jsonb) returns tstzrange
language plpgsql stable set search_path='' as $$
begin
 return private.krug_crm_interval(b);
exception when data_exception then return null;
end $$;
revoke all on function private.krug_reminder_slot(jsonb) from public,anon,authenticated;
-- Minute worker picks up staff-created sessions, with a five-minute catch-up window.
create or replace function private.krug_crm_reminders(doc jsonb, clock_at timestamptz)
returns table(cid uuid, chat bigint, kind text, event_key text, due timestamptz, ctx jsonb)
language sql stable set search_path='' as $$
 with sessions as materialized (
 select c.id cid,c.telegram_user_id chat,c.name,b,private.krug_reminder_slot(b) slot
 from jsonb_array_elements(doc->'bookings') b
 join public.clients c on b->>'clientId'='miniapp-client-'||c.id::text
 where b->>'status'='подтверждено' and nullif(b->>'id','') is not null
 and coalesce(b->>'source','')<>'miniapp' and nullif(b->>'miniAppBookingId','') is null
 and c.telegram_user_id>0 and c.telegram_blocked_at is null and c.merged_into_client_id is null
 and b->>'date' between to_char(clock_at at time zone 'Europe/Moscow','YYYY-MM-DD')
 and to_char((clock_at+interval '24 hours') at time zone 'Europe/Moscow','YYYY-MM-DD')
 )
 select s.cid,s.chat,t.kind,
 concat_ws(':','crm-reminder',s.cid,s.b->>'id',extract(epoch from lower(slot)),t.kind),
 lower(slot)-t.delta,
 jsonb_build_object('client_name',s.name,'service',coalesce(s.b->>'serviceName',s.b->>'service','Студия'),
 'date',to_char(lower(slot) at time zone 'Europe/Moscow','DD.MM.YYYY'),
 'time',to_char(lower(slot) at time zone 'Europe/Moscow','HH24:MI'),
 'duration',trim_scale(round(extract(epoch from upper(slot)-lower(slot))/3600,2))::text,
 'staff',coalesce(s.b->>'staffName','—'),'price',coalesce(s.b->>'price','—'),'bonuses',0)
 from sessions s cross join (values ('reminder_24h',interval '24 hours'),('reminder_2h',interval '2 hours')) t(kind,delta)
 where lower(slot)-t.delta between clock_at-interval '5 minutes' and clock_at
$$;
revoke all on function private.krug_crm_reminders(jsonb,timestamptz) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION private.krug_tg_booking()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare k text; revision text:=gen_random_uuid()::text; r record; meaningful boolean;
begin
 if TG_OP='INSERT' then k:='created'; meaningful:=true;
 else
   meaningful:=row(new.client_id,new.status,new.starts_at,new.ends_at,new.service_id,new.staff_id,new.price_rub)
     is distinct from row(old.client_id,old.status,old.starts_at,old.ends_at,old.service_id,old.staff_id,old.price_rub);
   if not meaningful then return new; end if;
   if new.status is distinct from old.status then
     k:=case new.status when 'confirmed' then 'confirmed' when 'completed' then 'completed'
       when 'cancelled' then case when current_setting('krug.telegram_cancel_actor',true)='client' then 'cancelled_client' else 'cancelled_studio' end else null end;
   else k:='changed'; end if;
 end if;
 if k is not null then
   -- Assignment and bonus reservation happen in the creation transaction: refresh the receipt.
   if k='changed' and new.created_at=now() and exists(select 1 from telegram_notifications where event_key='created:'||new.id and status='pending') then
     update telegram_notifications set context=private.krug_tg_context(new.client_id,new.id) where event_key='created:'||new.id and status='pending';
   else
     perform private.krug_tg_enqueue(new.client_id,k,case when k='created' then 'created:'||new.id else new.id||':'||k||':'||revision end,new.id);
   end if;
 end if;
 update telegram_notifications set status='skipped',lease_token=null,lease_until=null,last_error='BOOKING_CHANGED'
   where booking_id=new.id and kind like 'reminder_%' and status in ('pending','processing');
 if new.status='confirmed' then
   for r in select * from (values ('reminder_24h',interval '24 hours'),('reminder_2h',interval '2 hours')) as t(kind,delta) loop
     if new.starts_at-r.delta>now() then
       perform private.krug_tg_enqueue(new.client_id,r.kind,new.id||':'||r.kind||':'||revision,new.id,new.starts_at-r.delta);
     end if;
   end loop;
 end if;
 return new;
end $function$;

CREATE OR REPLACE FUNCTION public.krug_telegram_preferences(p_telegram_user_id bigint, p_changes jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare cid uuid; r notification_preferences;
begin
 select id into cid from clients where telegram_user_id=p_telegram_user_id and merged_into_client_id is null;
 if cid is null then raise exception 'CLIENT_NOT_FOUND'; end if;
 insert into notification_preferences(client_id,marketing_enabled) values(cid,false) on conflict do nothing;
 if p_changes is not null then
   if jsonb_typeof(p_changes)<>'object' or exists(select 1 from jsonb_each(p_changes) e where e.key not in ('marketing_enabled','reminders_enabled','reminder_30m_enabled') or jsonb_typeof(e.value)<>'boolean') then raise exception 'TELEGRAM_PREFERENCES_INVALID'; end if;
   update notification_preferences set
     marketing_enabled=coalesce((p_changes->>'marketing_enabled')::boolean,marketing_enabled),
     marketing_consented_at=case when p_changes->>'marketing_enabled'='true' then now() when p_changes->>'marketing_enabled'='false' then null else marketing_consented_at end,
     reminders_enabled=true,reminder_30m_enabled=false,updated_at=now() where client_id=cid;
 end if;
 select * into r from notification_preferences where client_id=cid;
 return jsonb_build_object('transactional_required',true,'marketing_enabled',r.marketing_enabled and r.marketing_consented_at is not null,
 'reminders_enabled',r.reminders_enabled,'reminder_30m_enabled',r.reminder_30m_enabled);
end $function$;

CREATE OR REPLACE FUNCTION private.krug_tg_eligible(n telegram_notifications)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
 select exists(select 1 from clients c left join notification_preferences p on p.client_id=c.id
 where c.id=n.client_id and c.telegram_user_id=n.telegram_user_id and c.telegram_blocked_at is null and c.merged_into_client_id is null
 and (n.campaign_id is null or (not c.is_banned and p.marketing_enabled and p.marketing_consented_at is not null))
 and (n.kind not like 'reminder_%' or (
   n.kind in ('reminder_24h','reminder_2h') and (
     exists(select from bookings b where b.id=n.booking_id and b.client_id=n.client_id
       and b.status='confirmed' and b.starts_at>now()
       and b.starts_at - case n.kind when 'reminder_24h' then interval '24 hours' else interval '2 hours' end
         between now()-interval '5 minutes' and now())
     or (n.booking_id is null and exists(select from crm_shared_state s
       cross join lateral private.krug_crm_reminders(s.data,now()) r
       where r.event_key=n.event_key and r.cid=n.client_id and r.kind=n.kind))
   )
 )))
$function$;
CREATE OR REPLACE FUNCTION public.krug_telegram_claim_one()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare n public.telegram_notifications;
begin
  update private.telegram_worker_state set last_run_at=now() where singleton=true;

  insert into public.telegram_notifications(client_id,telegram_user_id,kind,text,event_key,context,scheduled_at)
  select r.cid,r.chat,r.kind,'',r.event_key,r.ctx,r.due from public.crm_shared_state s
  cross join lateral private.krug_crm_reminders(s.data,now()) r
  on conflict(event_key) do nothing;

  update public.telegram_notifications
  set status='failed',last_error='DELIVERY_UNCERTAIN',lease_token=null,lease_until=null
  where status='processing' and lease_until<now();

  update public.telegram_notifications q
  set status='skipped',last_error='RECIPIENT_INELIGIBLE'
  where q.status='pending' and q.scheduled_at<=now() and not private.krug_tg_eligible(q);

  select *
  into n
  from public.telegram_notifications
  where status='pending' and scheduled_at<=now()
  order by (campaign_id is not null),(kind not like 'reminder_%'),scheduled_at,id
  for update skip locked
  limit 1;

  if n.id is not null then
    update public.telegram_notifications q
    set status='processing',attempts=attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '5 minutes'
    where q.id=n.id
    returning q.* into n;
  end if;

  perform private.krug_tg_campaign_counters();
  return case when n.id is null then null else to_jsonb(n) end;
end $function$;

update public.notification_preferences set reminders_enabled=true,reminder_30m_enabled=false
where not reminders_enabled or reminder_30m_enabled;
update public.telegram_notifications set status='skipped',last_error='REMINDER_DISABLED',lease_token=null,lease_until=null
where kind='reminder_30m' and status in ('pending','processing');
update public.telegram_templates set body='Напоминания о подтверждённой записи приходят автоматически за 24 часа и за 2 часа. Команда /marketing_on включает новости, /marketing_off отключает их.' where kind='settings';
update public.telegram_templates set body='{service} — {date} в {time} МСК. Ждём тебя в КРУГе.' where kind='reminder_2h' and body='{service} — сегодня в {time}. Ждём тебя в КРУГе.';
