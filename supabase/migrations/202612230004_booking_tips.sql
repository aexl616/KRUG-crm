create or replace function private.krug_sync_booking_tips() returns trigger
language plpgsql security definer set search_path='' as $$
declare b jsonb; t jsonb; p jsonb; payments jsonb; tip_total numeric; pct numeric; employee_amount numeric; studio_amount numeric; snap jsonb; bid text;
begin
 if jsonb_typeof(new.data->'bookings') is distinct from 'array' or jsonb_typeof(new.data->'payments') is distinct from 'array' then return new;end if;
 payments:=new.data->'payments';
 for b in select value from jsonb_array_elements(new.data->'bookings') loop
   bid:=b->>'id'; t:=b->'bookingTip';
   if t is null or jsonb_typeof(t)<>'object' then continue;end if;
   tip_total:=round(coalesce(t->>'amount','0')::numeric,2);pct:=coalesce(t->>'employeePercent','0')::numeric;
   if tip_total<0 or tip_total>1000000 or pct<0 or pct>100 or pct<>trunc(pct) or (tip_total>0 and pct>0 and nullif(b->>'employeeId','') is null) then raise exception 'INVALID_CRM_STATE: booking tip';end if;
   select value into p from jsonb_array_elements(payments) where value->>'tipBookingId'=bid limit 1;
   select coalesce(jsonb_agg(value),'[]'::jsonb) into payments from jsonb_array_elements(payments) where value->>'tipBookingId' is distinct from bid;
   if b->>'status' is distinct from 'завершено' or tip_total<=0 then continue;end if;
   employee_amount:=round(tip_total*pct/100,2);studio_amount:=tip_total-employee_amount;
   snap:=t->'distributionSnapshot';
   if jsonb_typeof(snap->'allocations') is distinct from 'array' or (studio_amount>0 and jsonb_array_length(snap->'allocations')=0) then raise exception 'INVALID_CRM_STATE: booking tip distribution';end if;
   if coalesce(snap->>'amount','0')::numeric<>studio_amount then snap:=private.krug_remote_rescale_snapshot(snap,studio_amount);end if;
   p:=coalesce(p,'{}')||jsonb_build_object('id',coalesce(p->>'id','booking-tip-'||bid),'tipBookingId',bid,'bookingId','','date',b->>'date','clientId',coalesce(b->>'clientId',''),'client',coalesce(b->>'client',b->>'clientName',''),'service','Чаевые','amount',tip_total,'method','По записи','employeeId',coalesce(b->>'employeeId',''),'employee',coalesce(b->>'employee',b->>'employeeName',''),'saleKind','tip','saleStatus','done','salePaid',true,'tipPercent',pct,'tipEmployee',employee_amount,'tipStudio',studio_amount,'distributionSnapshot',snap);
   payments:=payments||jsonb_build_array(p);
 end loop;
 new.data:=jsonb_set(new.data,'{payments}',payments);
 return new;
end $$;
drop trigger if exists krug_booking_tip_payment on public.crm_shared_state;
create trigger krug_booking_tip_payment before insert or update of data on public.crm_shared_state for each row execute function private.krug_sync_booking_tips();
CREATE OR REPLACE FUNCTION public.krug_crm_state_put_session(p_session uuid, p_expected_version bigint, p_data jsonb, p_updated_by text DEFAULT 'crm'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare v_user public.crm_staff_users%rowtype; v_row public.crm_shared_state%rowtype; v_data jsonb; v_by text := left(trim(coalesce(p_updated_by,'crm')),120);
begin
  v_user := private.krug_crm_session_user(p_session); 
       if v_user.role='manager' and (p_data - array['clients','bookings','studioBlocks']) <> '{}'::jsonb then
         raise exception 'CRM_FORBIDDEN';
       end if;
       if v_user.role='staff' then raise exception 'CRM_FORBIDDEN' using errcode='P0001'; end if;
  if p_data is null or jsonb_typeof(p_data)<>'object' then raise exception 'INVALID_CRM_STATE' using errcode='P0001'; end if;
  select * into v_row from public.crm_shared_state where singleton=true for update; if v_row.version<>coalesce(p_expected_version,0) then raise exception 'CRM_STATE_CONFLICT:%',v_row.version using errcode='P0001'; end if;
  if v_user.role in ('owner','admin') then
    if jsonb_typeof(coalesce(p_data->'clients','[]'::jsonb))<>'array' or jsonb_typeof(coalesce(p_data->'bookings','[]'::jsonb))<>'array' or jsonb_typeof(coalesce(p_data->'payments','[]'::jsonb))<>'array' or jsonb_typeof(coalesce(p_data->'expenses','[]'::jsonb))<>'array' or jsonb_typeof(coalesce(p_data->'payouts','[]'::jsonb))<>'array' or jsonb_typeof(coalesce(p_data->'studioBlocks','[]'::jsonb))<>'array' then raise exception 'INVALID_CRM_STATE' using errcode='P0001'; end if;
    v_data := jsonb_build_object('clients',coalesce(p_data->'clients','[]'::jsonb),'bookings',coalesce(p_data->'bookings','[]'::jsonb),'payments',coalesce(p_data->'payments','[]'::jsonb),'expenses',coalesce(p_data->'expenses','[]'::jsonb),'payouts',coalesce(p_data->'payouts','[]'::jsonb),'studioBlocks',coalesce(p_data->'studioBlocks','[]'::jsonb));
  else
    if jsonb_typeof(coalesce(p_data->'clients','[]'::jsonb))<>'array' or jsonb_typeof(coalesce(p_data->'bookings','[]'::jsonb))<>'array' or jsonb_typeof(coalesce(p_data->'studioBlocks','[]'::jsonb))<>'array' then raise exception 'INVALID_CRM_STATE' using errcode='P0001'; end if;
    if p_data ? 'bookings' and exists(
      select 1 from jsonb_array_elements(p_data->'bookings') b
      where b->'bookingTip' is distinct from (select old_b->'bookingTip' from jsonb_array_elements(v_row.data->'bookings') old_b where old_b->>'id'=b->>'id' limit 1)
    ) then raise exception 'CRM_FORBIDDEN';end if;
    v_data := v_row.data || jsonb_build_object('clients',coalesce(p_data->'clients',v_row.data->'clients','[]'::jsonb),'bookings',coalesce(p_data->'bookings',v_row.data->'bookings','[]'::jsonb),'studioBlocks',coalesce(p_data->'studioBlocks',v_row.data->'studioBlocks','[]'::jsonb));
  end if;
  if pg_column_size(v_data)>4000000 then raise exception 'CRM_STATE_TOO_LARGE' using errcode='P0001'; end if;
  update public.crm_shared_state set version=version+1,data=v_data,updated_at=now(),updated_by=case when v_by='' then v_user.name else v_by end where singleton=true returning * into v_row;
  return public.krug_crm_state_get_session(p_session);
end;$function$
;

