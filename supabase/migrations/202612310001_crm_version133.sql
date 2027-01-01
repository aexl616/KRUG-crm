create or replace function public.krug_crm_state_version(p_session uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v bigint;
begin
  perform private.krug_crm_session_user(p_session);
  select version into strict v from public.crm_shared_state where singleton;
  return jsonb_build_object('version',v);
end;
$$;
revoke all on function public.krug_crm_state_version(uuid) from public, anon, authenticated;
grant execute on function public.krug_crm_state_version(uuid) to service_role;
