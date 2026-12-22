create table private.phone_keys(singleton boolean primary key default true check(singleton), pair jsonb not null);
create table private.phone_devices(id uuid primary key default gen_random_uuid(), owner_id text not null, sub jsonb not null, unique(sub));
create table private.phone_jobs(id uuid primary key default gen_random_uuid(), device uuid references private.phone_devices on delete cascade, message text not null, created timestamptz default now(), ticket uuid, attempted timestamptz, attempts int default 0, reminder text, unique(device,reminder));
alter table private.phone_keys enable row level security;
alter table private.phone_devices enable row level security;
alter table private.phone_jobs enable row level security;
revoke all on private.phone_keys,private.phone_devices,private.phone_jobs from public,anon,authenticated;

create function public.krug_phone(p_action text,p_args jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid text; result jsonb;
begin
 if p_action='take' then
   with claimed as (
     update private.phone_jobs j set ticket=null from private.phone_devices d join public.crm_staff_users u on u.user_id::text=d.owner_id
     where j.ticket=(p_args->>'ticket')::uuid and j.device=d.id and u.active and u.role='owner' and j.attempted>now()-interval '1 minute'
     returning j.id,j.message,d.sub,d.id as device
   ) select jsonb_agg(c) into result from claimed c;
   if result is null then return null;end if;
   return jsonb_build_object('jobs',result,'keys',(select pair from private.phone_keys));
 elsif p_action='ack' then
   delete from private.phone_devices where id in(select value::uuid from jsonb_array_elements_text(p_args->'expired'));
   delete from private.phone_jobs where id in(select value::uuid from jsonb_array_elements_text(p_args->'sent'));
   return 'true';
 end if;
 select u.user_id::text into uid from public.crm_staff_sessions s join public.crm_staff_users u on s.user_id=u.user_id
 where s.token=(p_args->>'session')::uuid and s.expires_at>now() and u.active and u.role='owner';
 if uid is null then raise exception 'CRM_FORBIDDEN';end if;
 if p_action='key' then
   insert into private.phone_keys(pair) values(p_args->'pair') on conflict do nothing;
   return (select jsonb_build_object('key',pair->>'publicKey') from private.phone_keys);
 elsif p_action='subscribe' then
   insert into private.phone_devices(owner_id,sub) values(uid,p_args->'sub') on conflict(sub) do update set owner_id=excluded.owner_id;
   insert into private.phone_jobs(device,message) select id,'Уведомления подключены' from private.phone_devices where owner_id=uid and sub=p_args->'sub';
 elsif p_action='unsubscribe' then
   delete from private.phone_devices where owner_id=uid and sub=p_args->'sub';
 elsif p_action='status' then
   return to_jsonb(exists(select from private.phone_devices where owner_id=uid and sub=p_args->'sub'));
 end if;
 return 'true';
end $$;
revoke all on function public.krug_phone(text,jsonb) from public,anon,authenticated;
grant execute on function public.krug_phone(text,jsonb) to service_role;

create function private.phone_event() returns trigger language plpgsql security definer set search_path='' as $$
declare k text; label text; msg text; before_items jsonb; after_items jsonb;
begin
 if not exists(select from private.phone_devices) then return null;end if;
 if tg_table_name='crm_shared_state' then
   for k,label in select * from (values ('bookings','Записи'),('clients','Клиенты'),('expenses','Расходы'),('payments','Оплаты'),('payouts','Выплаты'),('studioBlocks','Перерывы')) t loop
     before_items:=old.data->k; after_items:=new.data->k;
     if before_items is not distinct from after_items then continue;end if;
     msg:=label||case when jsonb_array_length(after_items)>jsonb_array_length(before_items) then ' · добавлено'
       when jsonb_array_length(after_items)<jsonb_array_length(before_items) then ' · удалено' else ' · изменения' end;
     if k='bookings' then
       select 'Запись · '||coalesce(a->>'status','обновлена')||' · '||(a->>'date')||' '||(a->>'time') into label
       from jsonb_array_elements(after_items) a where not exists(select from jsonb_array_elements(before_items) b where a=b) limit 1;
       msg:=coalesce(label,msg);
     end if;
     insert into private.phone_jobs(device,message) select id,msg from private.phone_devices;
   end loop;
 else
   msg:=tg_argv[0]||case tg_op when 'INSERT' then ' · добавлено' when 'DELETE' then ' · удалено' else ' · изменения' end;
   insert into private.phone_jobs(device,message) select id,msg from private.phone_devices d
    where not exists(select from private.phone_jobs j where j.device=d.id and j.message=msg and j.created=now());
 end if;
 return null;
exception when others then raise warning 'phone event failed %',sqlstate;return null;
end $$;
create trigger phone_shared after update of data on public.crm_shared_state for each row execute function private.phone_event();
create trigger phone_visits after insert or update of status,starts_at,ends_at or delete on public.bookings for each row execute function private.phone_event('Запись Mini App');
create trigger phone_clients after insert or delete on public.clients for each row execute function private.phone_event('Клиенты Mini App');
create trigger phone_services after insert or update or delete on public.services for each row execute function private.phone_event('Услуги');
create trigger phone_prices after insert or update or delete on public.service_price_tiers for each row execute function private.phone_event('Цены');
create trigger phone_team after insert or update of name,role,active or delete on public.crm_staff_users for each row execute function private.phone_event('Сотрудники');
create trigger phone_rewards after insert on public.loyalty_transactions for each row execute function private.phone_event('Бонусы');
create trigger phone_blocks after insert or update or delete on public.studio_blocks for each row execute function private.phone_event('Перерывы');

create function private.phone_tick() returns void language plpgsql security definer set search_path='' as $$
declare t uuid:=gen_random_uuid();
begin
 if not exists(select from private.phone_devices) then return;end if;
 delete from private.phone_jobs where created<now()-interval '10 minutes' or attempts>=4 or (reminder is not null and created<now()-interval '90 seconds');
 with visits as (
   select b->>'id' id,lower(private.krug_crm_interval(b)) starts from public.crm_shared_state cross join lateral jsonb_array_elements(data->'bookings') b
   where b->>'status' in ('заявка','подтверждено') and coalesce(b->>'source','')<>'miniapp'
   union all select id::text,starts_at from public.bookings where status in ('request','confirmed')
 ), due as (
   select v.*,m from visits v cross join unnest(array[30,15,5]) m
   where starts>date_trunc('minute',now())+(m-1)*interval '1 minute' and starts<=date_trunc('minute',now())+m*interval '1 minute'
 )
 insert into private.phone_jobs(device,message,reminder)
 select d.id,'Запись через '||m||' мин · '||to_char(starts at time zone 'Europe/Moscow','HH24:MI')||' МСК',v.id||':'||starts||':'||m
 from due v cross join private.phone_devices d on conflict do nothing;
 update private.phone_jobs set ticket=t,attempted=now(),attempts=attempts+1 where id in
 (select id from private.phone_jobs where attempted is null or attempted<now()-interval '50 seconds' order by created limit 20 for update skip locked);
 if found then
   perform net.http_post(url:='https://krug-crm.vercel.app/api/crm-state',body:=jsonb_build_object('action','phoneDispatch','ticket',t),timeout_milliseconds:=15000);
 end if;
end $$;
revoke all on function private.phone_tick(),private.phone_event() from public,anon,authenticated;
select cron.schedule('krug-owner-push','* * * * *','select private.phone_tick()');
