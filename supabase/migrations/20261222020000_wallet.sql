create or replace function public.krug_wallet(p_telegram_user_id bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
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
     where b->>'clientId'='miniapp-client-'||cid::text and coalesce(b->>'source','')<>'miniapp'
     and b->>'status' in ('заявка','подтверждено','в процессе') and upper(i.slot)>now()
   )
   select jsonb_build_object('service',title,'start',to_char(t at time zone 'Europe/Moscow','DD.MM.YYYY · HH24:MI'),'status',status)
     into nearest from sessions order by t limit 1;
 end if;
 return jsonb_build_object('balance',points,'nearest',nearest,'rate',coalesce(rate,1),'enabled',coalesce(active,false));
end $$;
revoke all on function public.krug_wallet(bigint) from public,anon,authenticated;
grant execute on function public.krug_wallet(bigint) to service_role;
