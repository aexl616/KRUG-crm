alter table public.loyalty_transactions add column if not exists crm_booking_key text;
create unique index if not exists loyalty_crm_booking_once on public.loyalty_transactions(crm_booking_key);
create or replace function public.krug_claim_crm_client(p_user_id bigint,p_name text,p_username text)
returns void language plpgsql security definer set search_path='' as $$
declare nick text:=lower(ltrim(trim(coalesce(p_username,'')),'@')); target public.clients; candidate public.clients; n int;
begin
 if p_user_id is null or p_user_id<=0 then raise exception 'INVALID_TELEGRAM_USER_ID';end if;
 perform pg_advisory_xact_lock(hashtext('krug_crm_loyalty'));
 select * into target from public.clients where telegram_user_id=p_user_id and merged_into_client_id is null for update;
 if nick ~ '^[a-z0-9_]{5,32}$' then
   select count(*) into n from public.clients where merged_into_client_id is null and lower(ltrim(trim(coalesce(telegram_username,'')),'@'))=nick and id is distinct from target.id;
   if n=1 then
     select * into candidate from public.clients where merged_into_client_id is null and lower(ltrim(trim(coalesce(telegram_username,'')),'@'))=nick and id is distinct from target.id and telegram_user_id is null and legacy_crm_id is not null for update;
     if candidate.id is not null then
       if target.id is null then
         update public.clients set telegram_user_id=p_user_id,telegram_username=nick where id=candidate.id;
         return;
       elsif target.legacy_crm_id is null and not exists(select 1 from public.bookings where client_id=candidate.id) and not exists(select 1 from public.loyalty_reservations where client_id=candidate.id) then
         update public.loyalty_transactions set client_id=target.id where client_id=candidate.id;
         update public.clients set merged_into_client_id=target.id where id=candidate.id;
         update public.clients set legacy_crm_id=candidate.legacy_crm_id where id=target.id;
       end if;
     end if;
   end if;
 end if;
 if target.id is not null then update public.clients set telegram_username=nullif(nick,'') where id=target.id; end if;
end $$;
revoke all on function public.krug_claim_crm_client(bigint,text,text) from public,anon,authenticated;
grant execute on function public.krug_claim_crm_client(bigint,text,text) to service_role;
create or replace function private.krug_accrue_crm_booking() returns trigger language plpgsql security definer set search_path='' as $$
declare b jsonb; c jsonb; cid uuid; ck text; bk text; nick text; points int; setting public.loyalty_settings; n int;
begin
 perform pg_advisory_xact_lock(hashtext('krug_crm_loyalty'));
 select * into setting from public.loyalty_settings where singleton;
 if not coalesce(setting.enabled,false) then return new; end if;
 for b in select value from jsonb_array_elements(coalesce(new.data->'bookings','[]')) where value->>'status'='завершено' loop
   bk:=nullif(b->>'id',''); ck:=nullif(b->>'clientId','');
   if bk is null or ck is null or b->>'source'='miniapp' or nullif(b->>'miniAppBookingId','') is not null or exists(select 1 from jsonb_array_elements(coalesce(old.data->'bookings','[]')) o where o->>'id'=bk and o->>'status'='завершено') or exists(select 1 from public.loyalty_transactions where crm_booking_key=bk) then continue; end if;
   if coalesce(b->>'amount','') !~ '^[0-9]+(\.[0-9]+)?$' then continue;end if;
   points:=floor(least((b->>'amount')::numeric,10000000)*coalesce(setting.accrual_percent,0)/100/greatest(1,coalesce(setting.rubles_per_point,1)))::int;
   if points<=0 then continue;end if;
   select value into c from jsonb_array_elements(coalesce(new.data->'clients','[]')) where value->>'id'=ck limit 1;
   select id into cid from public.clients where merged_into_client_id is null and (legacy_crm_id=ck or 'miniapp-client-'||id::text=ck or id::text=c->>'miniAppClientId') order by (legacy_crm_id=ck) desc limit 1;
   if cid is null then
     nick:=lower(ltrim(trim(coalesce(nullif(c->>'telegram',''),b->>'telegram','')),'@'));
     if nick ~ '^[a-z0-9_]{5,32}$' then
       select count(*) into n from public.clients where merged_into_client_id is null and lower(ltrim(trim(coalesce(telegram_username,'')),'@'))=nick;
       if n=1 then
         select id into cid from public.clients where merged_into_client_id is null and lower(ltrim(trim(coalesce(telegram_username,'')),'@'))=nick and legacy_crm_id is null and telegram_user_id is not null;
         if cid is not null then update public.clients set legacy_crm_id=ck where id=cid; end if;
       end if;
     end if;
     if cid is null then
       insert into public.clients(name,telegram_username,legacy_crm_id,manual_origin) values(left(coalesce(nullif(c->>'name',''),nullif(b->>'client',''),'Клиент'),120),case when nick ~ '^[a-z0-9_]{5,32}$' then nick else null end,ck,true) returning id into cid;
     end if;
   end if;
   insert into public.loyalty_transactions(client_id,amount_points,crm_booking_key,kind,reason,created_by) values(cid,points,bk,'booking_accrual',left('Завершённая запись CRM · '||coalesce(b->>'service','Студия'),500),'system') on conflict(crm_booking_key) do nothing;
 end loop;
 return new;
end $$;
drop trigger if exists krug_crm_loyalty on public.crm_shared_state;
create trigger krug_crm_loyalty after update of data on public.crm_shared_state for each row execute function private.krug_accrue_crm_booking();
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

 perform public.krug_claim_crm_client(p_user_id,p_name,p_username);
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
end $function$
;
CREATE OR REPLACE FUNCTION public.krug_wallet(p_telegram_user_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cid uuid; nearest jsonb; points int:=0; rate numeric; active bool;
begin
 if p_telegram_user_id is null or p_telegram_user_id<=0 then raise exception 'INVALID_TELEGRAM_USER_ID';end if;
 select id into cid from public.clients where telegram_user_id=p_telegram_user_id and merged_into_client_id is null;
 select rubles_per_point,enabled into rate,active from public.loyalty_settings where singleton;
 if cid is not null then
   points:=greatest(0, public.krug_loyalty_balance(cid)-
    (select coalesce(sum(points_reserved.points),0) from public.loyalty_reservations points_reserved where client_id=cid and status='reserved'));
   with sessions as (
     select starts_at t,service_name_snapshot title,status from public.bookings
      where client_id=cid and status in ('request','confirmed','in_progress') and ends_at>now()
     union all
     select lower(i.slot),coalesce(b->>'serviceName',b->>'service','Студия'),
      case b->>'status' when 'заявка' then 'request' when 'в процессе' then 'in_progress' else 'confirmed' end
     from public.crm_shared_state s cross join lateral jsonb_array_elements(s.data->'bookings') b
     cross join lateral (select private.krug_crm_interval(b) slot) i
     where (b->>'clientId'='miniapp-client-'||cid::text or b->>'clientId'=(select legacy_crm_id from public.clients where id=cid)) and coalesce(b->>'source','')<>'miniapp'
     and b->>'status' in ('заявка','подтверждено','в процессе') and upper(i.slot)>now()
   )
   select jsonb_build_object('service',title,'start',to_char(t at time zone 'Europe/Moscow','DD.MM.YYYY · HH24:MI'),'status',status)
     into nearest from sessions order by t limit 1;
 end if;
 return jsonb_build_object('balance',points,'nearest',nearest,'rate',coalesce(rate,1),'enabled',coalesce(active,false));
end $function$
;

