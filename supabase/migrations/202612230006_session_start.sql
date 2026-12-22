create or replace function private.studio_tick() returns void language plpgsql security definer set search_path='' as $$
declare d jsonb; a jsonb; b jsonb; i int; changed boolean:=false;
begin
 select data into d from public.crm_shared_state where singleton for update;
 perform pg_advisory_xact_lock(hashtext('krug-studio-booking'));
 update public.bookings set status='in_progress',updated_at=now() where status in ('request','confirmed') and starts_at<=now();
 a:=d->'bookings';
 for i in 0..jsonb_array_length(a)-1 loop
 b:=a->i;
 if b->>'status' in ('заявка','подтверждено') and lower(private.krug_crm_interval(b))<=now() then
 a:=jsonb_set(a,array[i::text],b||jsonb_build_object('status','в процессе','updatedAt',now(),'statusHistory',coalesce(b->'statusHistory','[]')||jsonb_build_array(jsonb_build_object('status','в процессе','at',now(),'user','Система','note','Начало по расписанию'))));changed:=true;
 end if;
 end loop;
 if changed then update public.crm_shared_state set data=jsonb_set(d,'{bookings}',a),version=version+1,updated_at=now(),updated_by='studio-clock' where singleton;end if;
end $$;
