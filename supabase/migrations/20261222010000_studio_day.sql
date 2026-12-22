-- Studio day 0.13. Preserve "cancelled" for existing availability and client APIs.
create table if not exists private.studio_clock (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default true,
 grace integer not null default 15 check(grace between 0 and 120),
 since_at timestamptz not null default now()
);
insert into private.studio_clock default values on conflict do nothing;
alter table public.bookings add column if not exists auto_reason text;

-- Only the owner can use their active CRM session instead of a separate Mini App key.
-- Do not change the credential check for bootstrap, login or other RPCs.
create or replace function private.studio_management_token(p_token text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if p_token like 'crm:%' then
   return coalesce((private.krug_crm_session_user(substr(p_token,5)::uuid)).role='owner',false);
 end if;
 return coalesce(private.krug_admin_token_valid(p_token),false);
exception when invalid_text_representation or raise_exception then return false;
end $$;
revoke all on function private.studio_management_token(text) from public,anon,authenticated;
do $$
declare r record; src text;
begin
 for r in select oid,proname from pg_proc where pronamespace='public'::regnamespace and proname in
 ('krug_admin_app_overview','krug_admin_bookings_overview','krug_admin_import_clients','krug_admin_set_loyalty_policy',
 'krug_admin_set_ban','krug_admin_dismiss_merge','krug_admin_merge_candidate','krug_admin_confirm_booking',
 'krug_admin_start_booking','krug_admin_cancel_booking','krug_admin_settle_booking','krug_admin_adjust_loyalty') loop
  src:=replace(pg_get_functiondef(r.oid),'private.krug_admin_token_valid(p_token)','private.studio_management_token(p_token)');
  if strpos(src,'private.studio_management_token(p_token)')=0 then raise exception 'Unexpected auth guard %',r.proname; end if;
  if r.proname='krug_admin_bookings_overview' and strpos(src,'b.auto_reason')=0 then
    src:=replace(src,'''status'',b.status,','''autoReason'',b.auto_reason,''status'',b.status,');
    if strpos(src,'b.auto_reason')=0 then raise exception 'Unexpected booking projection'; end if;
  end if;
  execute src;
 end loop;
end $$;

create or replace function private.studio_tick() returns void
language plpgsql security definer set search_path='' as $$
declare cfg private.studio_clock; rowdata jsonb; arr jsonb; item jsonb; idx int;
  t timestamptz; reason text; rec record; updated boolean:=false;
begin
 select * into strict cfg from private.studio_clock;
 if not cfg.enabled then return; end if;
 select data into strict rowdata from public.crm_shared_state where singleton for update;
 perform pg_advisory_xact_lock(hashtext('krug-studio-booking'));
 for rec in select id,status from public.bookings
   where starts_at>=cfg.since_at and status in ('request','confirmed') and payment_status='unpaid'
     and paid_at is null and coalesce(paid_amount_rub,0)=0
     and starts_at<=now()-make_interval(mins=>case when status='confirmed' then cfg.grace else 0 end)
   for update skip locked loop
   -- An automatic cancellation never charges the client.
   update public.loyalty_reservations set status='refunded',resolved_at=now()
    where booking_id=rec.id and status='reserved';
   update public.bookings set status='cancelled',cancelled_at=now(),cancelled_after_start=true,
    bonus_reserved=0,amount_due_rub=price_rub,updated_at=now(),
    auto_reason=case rec.status when 'request' then 'expired' else 'no_show' end
    where id=rec.id;
 end loop;
 arr:=coalesce(rowdata->'bookings','[]'::jsonb);
 for idx in 0..jsonb_array_length(arr)-1 loop
   item:=arr->idx;
   if coalesce(item->>'status','') not in ('заявка','подтверждено')
     or coalesce(item->>'paymentId','')<>'' or item->>'paymentCreated'='true'
     or exists(select from jsonb_array_elements(rowdata->'payments') p where p->>'bookingId'=item->>'id')
     then continue; end if;
   if item->>'source'='miniapp' or coalesce(item->>'miniAppBookingId','')<>'' then
     select auto_reason into reason from public.bookings where id::text=item->>'miniAppBookingId' and status='cancelled';
     if reason is null then continue; end if;
   else
     t:=lower(private.krug_crm_interval(item));
     reason:=case item->>'status' when 'заявка' then 'expired' else 'no_show' end;
     if t is null or t<cfg.since_at or t+make_interval(mins=>case when reason='no_show' then cfg.grace else 0 end)>now() then continue; end if;
   end if;
   item:=item||jsonb_build_object('status','отменено','autoReason',reason,'updatedAt',now(),
     'statusHistory',coalesce(item->'statusHistory','[]')||jsonb_build_array(jsonb_build_object(
       'status','отменено','at',now(),'user','Система','note',case reason when 'no_show' then 'Не пришёл' else 'Заявка не подтверждена' end)));
   arr:=jsonb_set(arr,array[idx::text],item);updated:=true;
 end loop;
 if updated then
  update public.crm_shared_state set data=jsonb_set(rowdata,'{bookings}',arr),version=version+1,
   updated_at=now(),updated_by='studio-clock' where singleton;
 end if;
end $$;
revoke all on function private.studio_tick() from public,anon,authenticated;

create or replace function public.krug_studio_clock(p_session uuid,p_args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor public.crm_staff_users; cfg private.studio_clock; period_slot tstzrange;
  rec public.bookings; target text; action text:=p_args->>'action';
begin
 actor:=private.krug_crm_session_user(p_session);
 if action='clockSave' then
   if actor.role is distinct from 'owner' then raise exception 'CRM_FORBIDDEN'; end if;
   update private.studio_clock set enabled=(p_args->>'enabled')::boolean,grace=(p_args->>'grace')::int,
     since_at=case when not enabled and (p_args->>'enabled')::boolean then now() else since_at end;
 elsif action='restoreSession' then
   if actor.role is distinct from 'owner' then raise exception 'CRM_FORBIDDEN'; end if;
   perform pg_advisory_xact_lock(hashtext('krug-studio-booking'));
   select * into strict rec from public.bookings where id=(p_args->>'id')::uuid for update;
   if rec.status<>'cancelled' or rec.auto_reason is null or rec.ends_at<=now() or rec.payment_status<>'unpaid' then raise exception 'INVALID_CRM_STATE'; end if;
   period_slot:=tstzrange(rec.starts_at,rec.ends_at,'[)');
   if exists(select from public.bookings where status in ('request','confirmed','in_progress') and period_slot && tstzrange(starts_at,ends_at,'[)'))
     or exists(select from public.crm_shared_state s cross join lateral private.krug_crm_busy(s.data) b where b.period && period_slot)
     then raise exception 'SLOT_UNAVAILABLE'; end if;
   update public.bookings set status='in_progress',auto_reason=null,cancelled_at=null,cancelled_after_start=false,updated_at=now() where id=rec.id;
 elsif action is distinct from 'clockGet' then raise exception 'INVALID_CRM_STATE'; end if;
 select * into strict cfg from private.studio_clock;
 return jsonb_build_object('enabled',cfg.enabled,'grace',cfg.grace,'since',cfg.since_at);
end $$;
revoke all on function public.krug_studio_clock(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.krug_studio_clock(uuid,jsonb) to service_role;
select cron.schedule('krug-studio-day','* * * * *','select private.studio_tick()');
