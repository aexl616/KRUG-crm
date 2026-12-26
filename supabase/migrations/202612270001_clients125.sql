-- Merge profiles only when their normalized Telegram username matches.
-- Keep the existing CRM ID and the existing Telegram account/loyalty ledger.
create or replace function private.krug_crm_unique_clients125(d jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g record; keep jsonb; dup jsonb; app_client public.clients; ids text[]; cid text; k text; linked jsonb; tags jsonb;
begin
 for g in select lower(ltrim(trim(c->>'telegram'),'@')) nick
  from jsonb_array_elements(coalesce(d->'clients','[]')) c
  where nullif(ltrim(trim(c->>'telegram'),'@'),'') is not null
  group by 1
  having count(*)>1 and count(distinct nullif(c->>'telegramUserId',''))<=1
 loop
  select c into keep from jsonb_array_elements(d->'clients') c
   where lower(ltrim(trim(c->>'telegram'),'@'))=g.nick
   order by (c->>'id' not like 'miniapp-client-%') desc,
    (select count(*) from jsonb_array_elements(coalesce(d->'bookings','[]')) b where b->>'clientId'=c->>'id') desc,
    c->>'id' limit 1;
  cid:=keep->>'id';
  select array_agg(c->>'id') into ids from jsonb_array_elements(d->'clients') c
   where lower(ltrim(trim(c->>'telegram'),'@'))=g.nick and c->>'id'<>cid;
  for dup in select c from jsonb_array_elements(d->'clients') c where c->>'id'=any(ids) loop
   -- Base profile wins, but retain any bot registration metadata, notes and tags.
   select coalesce(jsonb_agg(distinct t),'[]') into tags from jsonb_array_elements(coalesce(keep->'tags','[]')||coalesce(dup->'tags','[]')) t;
   keep:=dup||keep||jsonb_build_object('tags',tags,'phone',coalesce(nullif(keep->>'phone',''),dup->>'phone',''),
     'notes',concat_ws(E'\n',nullif(keep->>'notes',''),case when dup->>'notes' is distinct from keep->>'notes' then nullif(dup->>'notes','') end),
     'comment',concat_ws(E'\n',nullif(keep->>'comment',''),case when dup->>'comment' is distinct from keep->>'comment' then nullif(dup->>'comment','') end));
  end loop;
  select * into app_client from public.clients where merged_into_client_id is null and lower(ltrim(trim(telegram_username),'@'))=g.nick
   order by (telegram_user_id is not null) desc,registered_in_app desc,created_at,id limit 1;
  if found then
   keep:=keep||jsonb_build_object('miniAppClientId',app_client.id,'telegramUserId',app_client.telegram_user_id,'registeredInApp',app_client.registered_in_app,'loyaltyBalance',public.krug_loyalty_balance(app_client.id),'source','crm');
  end if;
  keep:=keep||jsonb_build_object('telegram','@'||g.nick);
  d:=jsonb_set(d,'{clients}',(select coalesce(jsonb_agg(case when c->>'id'=cid then keep else c end order by ord),'[]') from jsonb_array_elements(d->'clients') with ordinality q(c,ord) where not(c->>'id'=any(ids))));
  foreach k in array array['bookings','payments'] loop
   select coalesce(jsonb_agg(case when c->>'clientId'=any(ids) then jsonb_set(c,'{clientId}',to_jsonb(cid)) else c end order by ord),'[]') into linked
    from jsonb_array_elements(coalesce(d->k,'[]')) with ordinality q(c,ord);
   d:=jsonb_set(d,array[k],linked);
  end loop;
 end loop;
 return d;
end $$;
revoke all on function private.krug_crm_unique_clients125(jsonb) from public,anon,authenticated;

create or replace function private.krug_crm_unique_clients_trigger125() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 new.data:=private.krug_crm_unique_clients125(new.data);
 return new;
end $$;
revoke all on function private.krug_crm_unique_clients_trigger125() from public,anon,authenticated;
drop trigger if exists b_krug_crm_unique_clients125 on public.crm_shared_state;
create trigger b_krug_crm_unique_clients125 before insert or update of data on public.crm_shared_state for each row execute function private.krug_crm_unique_clients_trigger125();

-- Avoid creating another manual client during legacy imports. Keep existing
-- canonical legacy ID, and match by username only when exactly one row exists.
do $$
declare src text;
begin
 select pg_get_functiondef('public.krug_admin_import_clients(text,jsonb)'::regprocedure) into src;
 src:=replace(src,'if v_client.id is null then
      insert into public.clients', 'if v_client.id is null and v_tg is not null then
      select * into v_client from public.clients where merged_into_client_id is null and lower(ltrim(trim(telegram_username),''@''))=lower(ltrim(trim(v_tg),''@'')) and
      (select count(*) from public.clients where merged_into_client_id is null and lower(ltrim(trim(telegram_username),''@''))=lower(ltrim(trim(v_tg),''@'')))=1 limit 1;
    end if;
    if v_client.id is null then
      insert into public.clients');
 if position('select count(*) from public.clients where merged_into_client_id' in src)=0 then raise exception 'Unexpected import function';end if;
 src:=replace(src,'v_name,phone=coalesce(v_phone,phone),telegram_username=coalesce(v_tg,telegram_username),manual_origin=true','v_name,phone=coalesce(v_phone,phone),telegram_username=coalesce(v_tg,telegram_username),legacy_crm_id=coalesce(legacy_crm_id,v_id),manual_origin=true');
 execute src;
end $$;

-- Existing duplicates. Backup the shared state and retain each retired client
-- row in the existing merge audit log. All operations run in one transaction.
create table if not exists private.krug_clients125_backup as
select * from public.crm_shared_state where singleton=true;
revoke all on private.krug_clients125_backup from public,anon,authenticated;
do $$
declare grp record; primary_c public.clients; dup public.clients; canonical text; snapshot jsonb; before_count int; after_count int; balance_before bigint; balance_after bigint;
begin
 perform pg_advisory_xact_lock(hashtext('krug_crm_loyalty'));
 select data into snapshot from public.crm_shared_state where singleton=true for update;
 lock table public.clients in share row exclusive mode;
 select coalesce(sum(amount_points),0) into balance_before from public.loyalty_transactions;
 for grp in select lower(ltrim(trim(telegram_username),'@')) nick
  from public.clients where merged_into_client_id is null and nullif(ltrim(trim(telegram_username),'@'),'') is not null
  group by 1 having count(*)>1 and count(distinct telegram_user_id)<=1
 loop
  select * into primary_c from public.clients where merged_into_client_id is null and lower(ltrim(trim(telegram_username),'@'))=grp.nick
   order by (telegram_user_id is not null) desc,registered_in_app desc,created_at,id limit 1 for update;
  select c->>'id' into canonical from jsonb_array_elements(snapshot->'clients') c where lower(ltrim(trim(c->>'telegram'),'@'))=grp.nick
   order by (c->>'id' not like 'miniapp-client-%') desc,
   (select count(*) from jsonb_array_elements(snapshot->'bookings') b where b->>'clientId'=c->>'id') desc,c->>'id' limit 1;
  for dup in select * from public.clients where merged_into_client_id is null and id<>primary_c.id and lower(ltrim(trim(telegram_username),'@'))=grp.nick for update loop
   insert into public.client_merge_log(primary_client_id,merged_client_id,primary_snapshot,merged_snapshot,merged_by)
    values(primary_c.id,dup.id,to_jsonb(primary_c),to_jsonb(dup),'crm-125');
   update public.bookings set client_id=primary_c.id where client_id=dup.id;
   update public.loyalty_transactions set client_id=primary_c.id where client_id=dup.id;
   update public.loyalty_reservations set client_id=primary_c.id where client_id=dup.id;
   update public.telegram_notifications set client_id=primary_c.id where client_id=dup.id;
   update public.clients set merged_into_client_id=primary_c.id where merged_into_client_id=dup.id;
   update public.client_merge_candidates set status='dismissed',resolved_at=now() where status='pending' and (app_client_id=dup.id or external_client_id=dup.id);
   if not exists(select 1 from public.notification_preferences where client_id=primary_c.id) then
    update public.notification_preferences set client_id=primary_c.id where client_id=dup.id;
   end if;
   update public.clients set merged_into_client_id=primary_c.id where id=dup.id;
   update public.clients set manual_origin=manual_origin or dup.manual_origin,other_origin=other_origin or dup.other_origin,
    registered_in_app=registered_in_app or dup.registered_in_app,first_studio_visit_at=least(first_studio_visit_at,dup.first_studio_visit_at),
    app_registered_at=least(app_registered_at,dup.app_registered_at),is_banned=is_banned or dup.is_banned,
    banned_at=coalesce(banned_at,dup.banned_at),ban_reason=coalesce(ban_reason,dup.ban_reason),
    phone=coalesce(nullif(phone,''),dup.phone),legacy_crm_id=coalesce(canonical,legacy_crm_id,dup.legacy_crm_id)
    where id=primary_c.id;
  end loop;
 end loop;
 -- The BEFORE trigger handles the profile ID mapping after the bonus guard.
 update public.crm_shared_state set version=version+1,updated_at=now(),updated_by='crm-125',data=data where singleton=true;
 select coalesce(sum(amount_points),0) into balance_after from public.loyalty_transactions;
 if balance_before<>balance_after then raise exception 'Loyalty balance mismatch';end if;
 if exists(select 1 from public.crm_shared_state s where jsonb_array_length(s.data->'bookings')<>jsonb_array_length(snapshot->'bookings') or jsonb_array_length(s.data->'payments')<>jsonb_array_length(snapshot->'payments')) then raise exception 'Order count mismatch';end if;
end $$;
