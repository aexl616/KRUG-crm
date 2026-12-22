create table private.crm_browsers(
  digest text primary key,
  user_id text not null references public.crm_staff_users(user_id) on delete cascade,
  session_id uuid not null unique,
  valid_until timestamptz not null
);
alter table private.crm_browsers enable row level security;
revoke all on private.crm_browsers from public,anon,authenticated;

create function private.crm_forget_browsers() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from private.crm_browsers where user_id=new.user_id;
  delete from public.crm_staff_sessions where user_id=new.user_id;
  delete from private.phone_devices where owner_id=new.user_id;
  return new;
end $$;
revoke all on function private.crm_forget_browsers() from public,anon,authenticated;
create trigger forget_browsers after update of password_hash,active,must_change_password on public.crm_staff_users
for each row when (old.password_hash is distinct from new.password_hash or not new.active or (new.must_change_password and not old.must_change_password))
execute function private.crm_forget_browsers();

create function public.krug_crm_browser(p_action text,p_digest text,p_args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  userkey text; sid uuid; result jsonb; expires timestamptz;
begin
  if p_action='logout' then
    for sid in delete from private.crm_browsers where digest=p_digest or session_id=(p_args->>'token')::uuid returning session_id loop
      delete from public.crm_staff_sessions where token=sid;
    end loop;
    delete from public.crm_staff_sessions where token=(p_args->>'token')::uuid;
    return 'true';
  end if;
  if p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then raise exception 'CRM_SESSION_INVALID';end if;
  if p_action='login' then
    perform 1 from public.crm_staff_users where lower(login)=lower(trim(p_args->>'login')) for update;
    result:=public.krug_crm_login(p_args->>'login',p_args->>'password');
    if not (result->'user'->>'mustChangePassword')::boolean then
      delete from private.crm_browsers where valid_until<=now();
      insert into private.crm_browsers values(p_digest,result->'user'->>'id',(result->>'token')::uuid,now()+interval '365 days');
    end if;
    return result;
  end if;
  if p_action<>'resume' then raise exception 'CRM_SESSION_INVALID';end if;
  select u.user_id into userkey from public.crm_staff_users u join private.crm_browsers b on b.user_id=u.user_id
    where b.digest=p_digest and u.active and not u.must_change_password for update of u;
  select session_id into sid from private.crm_browsers where digest=p_digest and user_id=userkey and valid_until>now() for update;
  if sid is null then raise exception 'CRM_SESSION_INVALID';end if;
  select expires_at into expires from public.crm_staff_sessions where token=sid and user_id=userkey;
  if expires is null or expires<=now() then
    delete from public.crm_staff_sessions where token=sid;
    insert into public.crm_staff_sessions(user_id) values(userkey) returning token into sid;
  end if;
  update private.crm_browsers set session_id=sid,valid_until=now()+interval '365 days' where digest=p_digest;
  return public.krug_crm_session_get(sid)||jsonb_build_object('token',sid);
end $$;
revoke all on function public.krug_crm_browser(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.krug_crm_browser(text,text,jsonb) to service_role;
