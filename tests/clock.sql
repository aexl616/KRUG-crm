begin;
-- Only inside a rolled back test transaction. No real client, Telegram or financial data.
do $$
declare b jsonb; x jsonb; v int;
begin
 if private.studio_management_token('crm:invalid') then raise exception 'invalid session'; end if;
 if exists(select from public.bookings) or exists(select from public.crm_shared_state where jsonb_array_length(data->'bookings')>0) then raise exception 'Requires empty bookings'; end if;
 update private.studio_clock set since_at=now()-interval '2 days';
 select jsonb_agg(jsonb_build_object('id',id,'status',status,'date',to_char(localstart,'YYYY-MM-DD'),'time',to_char(localstart,'HH24:MI'),'duration','1 час','paymentCreated',id=5) order by id)
 into b from (values (1,'заявка',2),(2,'подтверждено',16),(3,'подтверждено',8),(4,'в процессе',45),(5,'подтверждено',25),(6,'заявка',-20)) v(id,status,ago)
 cross join lateral (select (now() at time zone 'Europe/Moscow')-make_interval(mins=>ago) localstart) t;
 update public.crm_shared_state set data=jsonb_set(data,'{bookings}',b);
 perform private.studio_tick();
 select data->'bookings',version into x,v from public.crm_shared_state;
 -- 202612230006_session_start starts due visits instead of cancelling them.
 if x is null or exists(select from jsonb_array_elements(x) e
   where e->>'status' is distinct from case when e->>'id'='6' then 'заявка' else 'в процессе' end)
 or x->3<>b->3 or x->5<>b->5 then raise exception 'incorrect transition'; end if;
 perform private.studio_tick();
 if (select version from public.crm_shared_state)<>v then raise exception 'duplicate'; end if;
end $$;
select 'clock-ok' result;
do $$
declare cid uuid; bid uuid;
begin
 insert into public.clients(name) values ('Clock fixture') returning id into cid;
 insert into public.bookings(client_id,service_id,service_name_snapshot,starts_at,ends_at,price_rub,status,bonus_reserved)
 select cid,id,'Clock test',now()-interval '4 hours',now()-interval '3 hours',1000,'confirmed',10 from public.services limit 1 returning id into strict bid;
 insert into public.loyalty_reservations(client_id,booking_id,points) values(cid,bid,10);
 perform private.studio_tick();
 if not exists(select from public.bookings where id=bid and status='in_progress' and auto_reason is null and bonus_reserved=10)
 or not exists(select from public.loyalty_reservations where booking_id=bid and status='reserved') then raise exception 'Remote transition failed'; end if;
end $$;
select 'remote-ok' result;

rollback;
