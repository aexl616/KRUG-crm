alter table public.clients add column if not exists telegram_delivery_channel text not null default 'legacy' check(telegram_delivery_channel in ('legacy','cloud'));
alter table public.telegram_notifications add column if not exists delivery_channel text check(delivery_channel in ('legacy','cloud'));
CREATE OR REPLACE FUNCTION public.krug_telegram_update_routed(p_channel text, p_update_id bigint, p_user_id bigint, p_name text, p_username text, p_command text, p_blocked boolean DEFAULT NULL::boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare c clients; k text; changes jsonb; was_started boolean; is_started boolean;
begin
 if p_channel is null or p_channel not in ('legacy','cloud') or p_update_id is null or p_update_id<0 or p_update_id>9007199254740991 then raise exception 'INVALID_TELEGRAM_CHANNEL_OR_UPDATE'; end if;
 if p_channel='cloud' then p_update_id:=-p_update_id-1;end if;
 insert into private.telegram_updates(update_id) values(p_update_id) on conflict do nothing;
 if not found then return '{"duplicate":true}'::jsonb; end if;
 if p_user_id is null or p_user_id<=0 then raise exception 'TELEGRAM_USER_INVALID'; end if;
 perform pg_advisory_xact_lock(hashtext('telegram:'||p_user_id));
 if p_blocked is not null then
   update clients set telegram_blocked_at=case when p_blocked then now() else null end where telegram_user_id=p_user_id and telegram_delivery_channel=p_channel;
   return '{"accepted":true}'::jsonb;
 end if;

 insert into clients(telegram_user_id,name,telegram_username) values(p_user_id,left(coalesce(nullif(trim(p_name),''),'Гость'),120),p_username)
 on conflict(telegram_user_id) do nothing;
 select * into c from clients where telegram_user_id=p_user_id for update;
 was_started:=c.telegram_started_at is not null;
 update clients set telegram_delivery_channel=p_channel,telegram_blocked_at=null where id=c.id
   and (telegram_delivery_channel<>p_channel or telegram_blocked_at is not null);

 if p_command='/start' then
   k:=case when was_started then 'start_repeat' else 'welcome' end;
   update clients set telegram_started_at=coalesce(telegram_started_at,now()),telegram_blocked_at=null where id=c.id;
 elsif p_command='/hide_menu' then
   return jsonb_build_object('accepted',true,'hidden',true,'started_before',was_started,'started',was_started,'role',case when was_started then 'user' else 'guest' end);
 else
   k:='settings';
   changes:=case p_command
     when '/marketing_on' then '{"marketing_enabled":true}'::jsonb when '/marketing_off' then '{"marketing_enabled":false}'::jsonb
     when '/reminders_on' then '{"reminders_enabled":true}'::jsonb when '/reminders_off' then '{"reminders_enabled":false}'::jsonb
     when '/30m_on' then '{"reminder_30m_enabled":true}'::jsonb when '/30m_off' then '{"reminder_30m_enabled":false}'::jsonb else null end;
 end if;

 is_started:=was_started or p_command='/start';
 perform public.krug_telegram_preferences(p_user_id,changes);
 perform private.krug_tg_enqueue(c.id,k,'update:'||p_update_id);
 update telegram_notifications
 set context=context||jsonb_build_object('_delivery_channel',p_channel,'_command_menu',true,'_menu_started',is_started,'_menu_role',case when is_started then 'user' else 'guest' end)
 where event_key='update:'||p_update_id and status='pending';
 return jsonb_build_object('accepted',true,'kind',k,'command',p_command,'started_before',was_started,'started',is_started,'role',case when is_started then 'user' else 'guest' end);
end $function$;
revoke all on function public.krug_telegram_update_routed(text,bigint,bigint,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.krug_telegram_update_routed(text,bigint,bigint,text,text,text,boolean) to service_role;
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
    set status='processing',delivery_channel=coalesce(case when q.context->>'_delivery_channel' in ('legacy','cloud') then q.context->>'_delivery_channel' end,(select c.telegram_delivery_channel from public.clients c where c.id=q.client_id),'legacy'),attempts=attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '5 minutes'
    where q.id=n.id
    returning q.* into n;
  end if;

  perform private.krug_tg_campaign_counters();
  return case when n.id is null then null else to_jsonb(n) end;
end $function$;
CREATE OR REPLACE FUNCTION public.krug_telegram_finish(p_id uuid, p_lease uuid, p_result text, p_code text DEFAULT NULL::text, p_retry_after integer DEFAULT 60, p_message_id bigint DEFAULT NULL::bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare n telegram_notifications;
begin
 select * into n from telegram_notifications where id=p_id and lease_token=p_lease and status='processing' for update;
 if n.id is null then return false; end if;
 if p_result not in ('sent','retry','failed','blocked') then raise exception 'TELEGRAM_RESULT_INVALID'; end if;
 if p_result='blocked' then update clients set telegram_blocked_at=now() where id=n.client_id and telegram_delivery_channel=coalesce(n.delivery_channel,'legacy'); end if;
 update telegram_notifications set status=case when p_result='sent' then 'sent' when p_result='retry' and attempts<4 then 'pending' else 'failed' end,
 sent_at=case when p_result='sent' then now() else null end,telegram_message_id=p_message_id,
 last_error=case when p_result='sent' then null else left(regexp_replace(coalesce(p_code,'DELIVERY_FAILED'),'[^A-Z0-9_]','','g'),80) end,
 scheduled_at=case when p_result='retry' then now()+make_interval(secs=>greatest(1,least(p_retry_after,86400))) else scheduled_at end,
 lease_token=null,lease_until=null where id=p_id;
 perform private.krug_tg_campaign_counters(); return true;
end $function$;
