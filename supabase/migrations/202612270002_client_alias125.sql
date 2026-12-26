-- Normalize references from a stale browser after a profile merge.
create or replace function private.krug_crm_unique_clients_trigger125() returns trigger
language plpgsql security definer set search_path='' as $$
declare k text; linked jsonb;
begin
 new.data:=private.krug_crm_unique_clients125(new.data);
 foreach k in array array['bookings','payments'] loop
  select coalesce(jsonb_agg(case when mapped.cid is not null then jsonb_set(item,'{clientId}',to_jsonb(mapped.cid)) else item end order by ord),'[]') into linked
  from jsonb_array_elements(coalesce(new.data->k,'[]')) with ordinality q(item,ord)
  left join lateral (
   select c->>'id' cid from public.clients old_client join public.clients active_client on old_client.merged_into_client_id=active_client.id
   cross join lateral jsonb_array_elements(coalesce(new.data->'clients','[]')) c
   where active_client.merged_into_client_id is null
    and item->>'clientId' in (old_client.legacy_crm_id,'miniapp-client-'||old_client.id::text)
    and (c->>'id'=active_client.legacy_crm_id or c->>'miniAppClientId'=active_client.id::text)
    and not exists(select 1 from jsonb_array_elements(coalesce(new.data->'clients','[]')) x where x->>'id'=item->>'clientId')
   limit 1
  ) mapped on true;
  new.data:=jsonb_set(new.data,array[k],linked);
 end loop;
 return new;
end $$;
revoke all on function private.krug_crm_unique_clients_trigger125() from public,anon,authenticated;
