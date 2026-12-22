alter table public.crm_staff_users drop constraint crm_staff_users_role_check;
alter table public.crm_staff_users add constraint crm_staff_users_role_check
 check (role in ('owner','admin','manager','engineer','staff'));

-- Return daily cash totals only, never individual transactions.
create function private.krug_daily_cash(items jsonb, payout boolean)
returns jsonb language sql immutable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('date',d,'amount',total) order by d),'[]'::jsonb)
 from (
   select left(case when payout then coalesce(nullif(v->>'paidAt',''),v->>'createdAt') else v->>'date' end,10) d,
          sum(case when v->>'amount' ~ '^-?[0-9]+([.][0-9]+)?$' then round((v->>'amount')::numeric,2) else 0 end) total
   from jsonb_array_elements(items) v
   where not payout or coalesce(v->>'status','') in ('','Выплачено')
   group by 1
 ) daily;
$$;
revoke all on function private.krug_daily_cash(jsonb,boolean) from public,anon,authenticated;

do $$
declare r record; src text; changed text; n int:=0;
begin
 for r in select oid,proname from pg_proc where pronamespace='public'::regnamespace and proname in
 ('krug_crm_staff_update','krug_crm_staff_create','krug_crm_state_get_session','krug_crm_state_put_session') loop
   src:=pg_get_functiondef(r.oid);
   if r.proname like 'krug_crm_staff_%' then
     changed:=replace(src,'''owner'',''admin'',''engineer'',''staff''','''owner'',''admin'',''manager'',''engineer'',''staff''');
   elsif r.proname='krug_crm_state_get_session' then
     changed:=replace(src,'elsif v_user.role=''engineer'' then', $branch$
     elsif v_user.role='manager' then
       v_write:='["clients","bookings","studioBlocks"]'::jsonb;
       v_read:=v_write;
       v_data:=jsonb_build_object('clients',v_row.data->'clients','bookings',v_row.data->'bookings',
         'studioBlocks',v_row.data->'studioBlocks','overview',jsonb_build_object(
           'payments',private.krug_daily_cash(v_row.data->'payments',false),
           'expenses',private.krug_daily_cash(v_row.data->'expenses',false),
           'payouts',private.krug_daily_cash(v_row.data->'payouts',true)));
     elsif v_user.role='engineer' then$branch$);
   else
     changed:=replace(src,'if v_user.role=''staff'' then', $branch$
       if v_user.role='manager' and (p_data - array['clients','bookings','studioBlocks']) <> '{}'::jsonb then
         raise exception 'CRM_FORBIDDEN';
       end if;
       if v_user.role='staff' then$branch$);
   end if;
   if changed=src then raise exception 'Unexpected function %',r.proname;end if;
   execute changed;
   n:=n+1;
 end loop;
 if n<>4 then raise exception 'Unexpected function count';end if;
end $$;
