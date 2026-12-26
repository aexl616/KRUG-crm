create or replace function private.krug_reverse124() returns trigger
language plpgsql security definer set search_path='' as $$
declare b jsonb; n jsonb; tx public.loyalty_transactions;
begin
 if old.data->'bookings' is not distinct from new.data->'bookings' then return new; end if;
 perform pg_advisory_xact_lock(hashtext('krug_crm_loyalty'));
 for b in select value from jsonb_array_elements(old.data->'bookings') where value->>'status'='завершено' loop
  select value into n from jsonb_array_elements(new.data->'bookings') where value->>'id'=b->>'id';
  if n->>'status'='завершено' then
   if (n->>'clientId',n->>'amount',n->>'serviceId',n->'studioLines') is distinct from
      (b->>'clientId',b->>'amount',b->>'serviceId',b->'studioLines')
      and exists(select 1 from public.loyalty_transactions where crm_booking_key=b->>'id' and kind='booking_accrual')
   then raise exception 'INVALID_CRM_STATE: reopen before editing bonus base'; end if;
   continue;
  end if;
  if exists(select 1 from jsonb_array_elements(new.data->'payments') p where b->>'id' in (p->>'bookingId',p->>'tipBookingId')) then raise exception 'INVALID_CRM_STATE: linked payments';end if;
  select * into tx from public.loyalty_transactions where crm_booking_key=b->>'id' and kind='booking_accrual' for update;
  if not found then continue; end if;
  perform 1 from public.clients where id=tx.client_id for update;
  if public.krug_loyalty_balance(tx.client_id)<tx.amount_points then raise exception 'INVALID_CRM_STATE: spent points';end if;
  update public.loyalty_transactions set crm_booking_key='prior-'||tx.id::text where id=tx.id;
  insert into public.loyalty_transactions(client_id,amount_points,crm_booking_key,kind,reason,created_by)
  values(tx.client_id,-tx.amount_points,'reverse-'||tx.id::text,'manual_writeoff','Отмена начисления по записи '||(b->>'id'),'CRM');
 end loop;
 return new;
end $$;
revoke all on function private.krug_reverse124() from public,anon,authenticated;
create trigger a_krug_reverse124 before update of data on public.crm_shared_state for each row execute function private.krug_reverse124();
