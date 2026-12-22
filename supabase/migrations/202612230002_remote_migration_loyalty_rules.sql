create or replace function private.krug_loyalty_eligible(service_id text,service_name text)
returns boolean language sql immutable set search_path='' as $$
 select coalesce(service_id in ('hourly-recording','hourly-rent','svc-podcast-record','svc-work-hour','hourly-morning'),false)
 or lower(trim(coalesce(service_name,''))) ~ '^(запись( утро)?( [0-9]+ час(а|ов)?)?|утренняя запись|запись подкаста( [0-9]+ час(а|ов)?)?|аренда( студии)?( [0-9]+ час(а|ов)?| день| ночь)?|почасовая|час(ы)? работы( [0-9]+ час(а|ов)?)?)$'
$$;
CREATE OR REPLACE FUNCTION private.krug_accrue_crm_booking()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b jsonb; c jsonb; cid uuid; ck text; bk text; nick text; points int; setting public.loyalty_settings; n int;
begin
 perform pg_advisory_xact_lock(hashtext('krug_crm_loyalty'));
 select * into setting from public.loyalty_settings where singleton;
 if not coalesce(setting.enabled,false) then return new; end if;
 for b in select value from jsonb_array_elements(coalesce(new.data->'bookings','[]')) where value->>'status'='завершено' loop
   if not private.krug_loyalty_eligible(b->>'serviceId',coalesce(b->>'serviceName',b->>'service')) then continue; end if;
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
end $function$
;
CREATE OR REPLACE FUNCTION public.krug_admin_settle_booking(p_token text, p_booking_id uuid, p_paid_amount integer DEFAULT NULL::integer, p_payment_method text DEFAULT 'На студии'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_booking public.bookings%rowtype;
  v_res public.loyalty_reservations%rowtype;
  v_settings public.loyalty_settings%rowtype;
  v_paid integer;
  v_earned integer := 0;
  v_rpp integer := 1;
begin
  if not private.studio_management_token(p_token) then raise exception 'ADMIN_UNAUTHORIZED' using errcode='P0001'; end if;
  select * into v_booking from public.bookings where id=p_booking_id for update;
  if not found then raise exception 'BOOKING_NOT_FOUND' using errcode='P0001'; end if;
  if v_booking.status='cancelled' then raise exception 'BOOKING_CANCELLED' using errcode='P0001'; end if;
  if now()<v_booking.starts_at then raise exception 'PAYMENT_BEFORE_START' using errcode='P0001'; end if;
  if v_booking.payment_status='paid' then
    return jsonb_build_object('id',v_booking.id,'status',v_booking.status,'paymentStatus','paid','paidAmount',v_booking.paid_amount_rub,'bonusSpent',v_booking.bonus_spent,'bonusEarned',coalesce((select amount_points from public.loyalty_transactions where booking_id=v_booking.id and kind='booking_accrual'),0));
  end if;

  v_paid := coalesce(p_paid_amount,v_booking.amount_due_rub);
  if v_paid < 0 or v_paid > 10000000 then raise exception 'INVALID_PAID_AMOUNT' using errcode='P0001'; end if;
  if char_length(trim(coalesce(p_payment_method,'')))<2 or char_length(p_payment_method)>120 then raise exception 'INVALID_PAYMENT_METHOD' using errcode='P0001'; end if;

  select * into v_res from public.loyalty_reservations where booking_id=v_booking.id and status='reserved' for update;
  if v_res.id is not null then
    insert into public.loyalty_transactions(client_id,booking_id,amount_points,kind,reason,created_by)
    values(v_booking.client_id,v_booking.id,-v_res.points,'booking_spend','Списание за оплаченную сессию','system')
    on conflict do nothing;
    update public.loyalty_reservations set status='spent',resolved_at=now() where id=v_res.id;
  end if;

  select * into v_settings from public.loyalty_settings where singleton=true;
  v_rpp := greatest(1,coalesce(v_settings.rubles_per_point,1));
  if coalesce(v_settings.enabled,false) and coalesce(v_settings.accrual_percent,0)>0 and v_paid>0 and private.krug_loyalty_eligible(v_booking.service_id::text,v_booking.service_name_snapshot) then
    v_earned := floor((v_paid * v_settings.accrual_percent / 100.0) / v_rpp)::integer;
    if v_earned>0 then
      insert into public.loyalty_transactions(client_id,booking_id,amount_points,kind,reason,created_by)
      values(v_booking.client_id,v_booking.id,v_earned,'booking_accrual','Начисление за оплаченную сессию','system')
      on conflict do nothing;
    end if;
  end if;

  update public.bookings set
    status='completed',payment_status='paid',paid_at=now(),paid_amount_rub=v_paid,
    payment_method=trim(p_payment_method),bonus_spent=coalesce(v_res.points,0),bonus_reserved=0
  where id=v_booking.id returning * into v_booking;

  return jsonb_build_object('id',v_booking.id,'status',v_booking.status,'paymentStatus',v_booking.payment_status,
    'paidAmount',v_booking.paid_amount_rub,'paymentMethod',v_booking.payment_method,
    'bonusSpent',v_booking.bonus_spent,'bonusEarned',v_earned,'loyaltyBalance',public.krug_loyalty_available(v_booking.client_id));
end;
$function$
;

-- Run the normal idempotent accrual trigger against historical eligible bookings, without altering their dates/statuses.
create temp table krug_loyalty_backfill_0161(data jsonb) on commit drop;
create trigger krug_loyalty_backfill after update of data on krug_loyalty_backfill_0161 for each row execute function private.krug_accrue_crm_booking();
do $$
declare d jsonb; b jsonb; p jsonb; pp jsonb; payment_id text; converted jsonb; kept jsonb; paid boolean; n int; 
begin
 select data into d from public.crm_shared_state where singleton for update;
 insert into krug_loyalty_backfill_0161 values ('{"bookings":[],"clients":[]}');
 update krug_loyalty_backfill_0161 set data=d;
 -- Exact observed remote service; preserve each original booking inside the sale for historical audit.
 for b in select value from jsonb_array_elements(d->'bookings') where value->>'serviceId'='svc-mixing' and value->>'service'='Сведение' and value->>'duration'='1 день' loop
   select count(*) into n from jsonb_array_elements(d->'payments') item where item->>'bookingId'=b->>'id' or item->>'id'=b->>'paymentId';
   if n>1 then raise exception 'Ambiguous payment linkage for remote booking';end if;
   select value into p from jsonb_array_elements(d->'payments') where value->>'bookingId'=b->>'id' or value->>'id'=b->>'paymentId' limit 1;
   paid:=p is not null;
   payment_id:=coalesce(p->>'id',gen_random_uuid()::text);
   converted:=coalesce(p,'{}'::jsonb)||jsonb_build_object(
    'id',payment_id,'bookingId','','legacyBooking',b,'legacyBookingId',b->>'id',
    'clientId',b->>'clientId','client',coalesce(p->>'client',b->>'client',b->>'clientName'),
    'employeeId',b->>'employeeId','employee',b->>'employee','performer',b->>'employee',
    'serviceId',b->>'serviceId','service',b->>'service','mixing',b->'mixing',
    'saleKind','remote','saleStatus',case when b->>'status'='завершено' then 'done' else 'active' end,
    'salePaid',paid,'amount',case when paid then (p->>'amount')::numeric else 0 end,
    'orderAmount',(b->>'amount')::numeric,'orderDate',b->>'date','date',coalesce(p->>'date',b->>'date'),
    'deadline',((b->>'date')::date+2)::text,
    'method',coalesce(p->>'method','На студии'),'comment',coalesce(p->>'comment',b->>'comment',''),
    'createdAt',b->>'createdAt','updatedAt',now(),
    'distributionSnapshot',coalesce(p->'distributionSnapshot',jsonb_build_object('amount',0,'version',1,'categoryId','mixing','allocations','[]'::jsonb))
   );
   select coalesce(jsonb_agg(value),'[]'::jsonb) into kept from jsonb_array_elements(d->'payments') where value->>'id'<>payment_id;
   d:=jsonb_set(d,'{payments}',kept||jsonb_build_array(converted));
   select coalesce(jsonb_agg(value),'[]'::jsonb) into kept from jsonb_array_elements(d->'bookings') where value->>'id'<>b->>'id';
   d:=jsonb_set(d,'{bookings}',kept);
 end loop;
 update public.crm_shared_state set data=d,version=version+1,updated_at=now(),updated_by='migration:0161' where singleton;
end $$;

