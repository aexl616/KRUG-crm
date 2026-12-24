do $access$
declare f record; src text; dest text; guard text; needle text; n int:=0;
begin
 for f in select oid,proname from pg_proc where pronamespace='public'::regnamespace and proname in ('krug_crm_staff_update','krug_crm_staff_create','krug_crm_staff_delete','krug_crm_staff_schedule','krug_crm_state_put_session') loop
 src:=pg_get_functiondef(f.oid);
 if position('/* settings-readonly-11 */' in src)>0 then n:=n+1;continue;end if;
 if f.proname='krug_crm_state_put_session' then
 needle:='if pg_column_size';
 guard:=$g$if v_user.user_id='56520b97-4643-4bc2-bf6b-da1feb58dd9f' and coalesce(v_data->'rules11','[]'::jsonb) is distinct from coalesce(v_row.data->'rules11','[]'::jsonb) then raise exception 'CRM_FORBIDDEN'; end if; $g$;
 elsif f.proname='krug_crm_staff_schedule' then
 needle:='if actor.role not in';
 guard:=$g$if actor.user_id='56520b97-4643-4bc2-bf6b-da1feb58dd9f' and p_profile is not null then raise exception 'CRM_FORBIDDEN'; end if; $g$;
 else
 needle:='v_actor := private.krug_crm_assert_staff_manager(p_token);';
 guard:=$g$if v_actor.user_id='56520b97-4643-4bc2-bf6b-da1feb58dd9f' then raise exception 'CRM_FORBIDDEN'; end if; $g$;
 end if;
 guard:='/* settings-readonly-11 */ '||guard;
 dest:=replace(src,needle,case when needle like 'v_actor%' then needle||guard else guard||needle end);
 if src=dest then raise exception 'unknown function %',f.proname;end if;
 execute dest;n:=n+1;
 end loop;
 if n<>5 then raise exception 'unexpected routine count';end if;
end $access$;
