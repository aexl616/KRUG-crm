do $m$
declare src text;
begin
 select pg_get_functiondef('public.krug_crm_state_get_session(uuid)'::regprocedure) into src;
 if position('walletChanges' in src)=0 then
 src:=regexp_replace(src,'v_write := v_read;[[:space:]]+v_data := v_row[.]data;', 'v_write := v_read; v_read := v_read || ''["walletChanges"]''::jsonb; v_data := v_row.data || jsonb_build_object(''walletChanges'',coalesce(v_row.data->''walletChanges'',''[]''::jsonb));');
 if position('walletChanges' in src)=0 then raise exception 'Unexpected reader';end if;
 execute src;
 end if;
 select pg_get_functiondef('public.krug_crm_state_put_session(uuid,bigint,jsonb,text)'::regprocedure) into src;
 if position('walletChanges' in src)=0 then
 src:=replace(src,'v_data := jsonb_build_object(''rules11''','v_data := jsonb_build_object(''walletChanges'',coalesce(v_row.data->''walletChanges'',''[]''::jsonb),''rules11''');
 if position('walletChanges' in src)=0 then raise exception 'Unexpected writer';end if;
 execute src;
 end if;
end $m$;
create or replace function public.krug_wallet_adjust(p_session uuid,p_version bigint,p_id uuid,p_wallet text,p_delta bigint,p_note text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor public.crm_staff_users; r public.crm_shared_state; history jsonb;
begin
 actor:=private.krug_crm_session_user(p_session);
 if actor.user_id is null or actor.role not in ('owner','admin') then raise exception 'CRM_FORBIDDEN';end if;
 if p_id is null or p_wallet is null or p_wallet not in ('ae','aura','ysog','buga','common') or coalesce(p_delta,0)=0 or p_delta not between -1000000000 and 1000000000 or length(p_note)>200 then raise exception 'INVALID_CRM_STATE';end if;
 select * into strict r from public.crm_shared_state where singleton for update;
 history:=coalesce(r.data->'walletChanges','[]'::jsonb);
 if exists(select from jsonb_array_elements(history) x where x->>'id'=p_id::text) then return public.krug_crm_state_get_session(p_session); end if;
 if r.version is distinct from p_version then raise exception 'CRM_STATE_CONFLICT:%',r.version; end if;
 history:=history||jsonb_build_array(jsonb_build_object('id',p_id,'wallet',p_wallet,'delta',p_delta,'note',trim(coalesce(p_note,'')),'author',actor.name,'actorId',actor.user_id,'createdAt',now()));
 if pg_column_size(jsonb_set(r.data,'{walletChanges}',history))>4000000 then raise exception 'CRM_STATE_TOO_LARGE'; end if;
 update public.crm_shared_state set data=jsonb_set(r.data,'{walletChanges}',history),version=r.version+1,updated_at=now(),updated_by=actor.name where singleton;
 return public.krug_crm_state_get_session(p_session);
end $$;
revoke all on function public.krug_wallet_adjust(uuid,bigint,uuid,text,bigint,text) from public,anon,authenticated;
grant execute on function public.krug_wallet_adjust(uuid,bigint,uuid,text,bigint,text) to service_role;
