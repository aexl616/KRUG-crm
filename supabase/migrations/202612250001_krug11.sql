do $migration$
declare src text;
begin
 select pg_get_functiondef('public.krug_crm_state_put_session(uuid,bigint,jsonb,text)'::regprocedure) into src;
 if position('''rules11''' in src)=0 then
 src:=replace(src,'v_data := jsonb_build_object(''clients'',coalesce(p_data', 'v_data := jsonb_build_object(''rules11'',coalesce(p_data->''rules11'',v_row.data->''rules11'',''[]''::jsonb),''clients'',coalesce(p_data');
 if position('''rules11''' in src)=0 then raise exception 'Unexpected save function';end if;
 execute src;
 end if;
 select pg_get_functiondef('public.krug_crm_state_get_session(uuid)'::regprocedure) into src;
 execute replace(src,'"payouts","studioBlocks"]','"payouts","studioBlocks","rules11"]');
end $migration$;
create or replace function private.krug_cert11() returns trigger language plpgsql security definer set search_path='' as $$
declare p jsonb; k text; c jsonb; cid uuid; nick text; points int; extra int; covered numeric; prior jsonb;
begin
 if new.data->'payments' is not distinct from old.data->'payments' then return new; end if;
 for prior in select value from jsonb_array_elements(old.data->'payments') where value->'redemption' is not null loop
 if not exists(select from jsonb_array_elements(new.data->'payments') x where x->'id' is not distinct from prior->'id' and x->'redemption' is not distinct from prior->'redemption' and x->'amount' is not distinct from prior->'amount' and x->'clientId' is not distinct from prior->'clientId' and x->'saleKind' is not distinct from prior->'saleKind' and x->'saleStatus' is not distinct from prior->'saleStatus') then raise exception 'INVALID_CRM_STATE: certificate redeemed'; end if;
 end loop;
 for p in select value from jsonb_array_elements(new.data->'payments') where value->>'saleKind'='certificate' and value->'redemption' is not null loop
 if exists(select from jsonb_array_elements(old.data->'payments') x where x->'id' is not distinct from p->'id' and x->'redemption' is not distinct from p->'redemption' and x->'amount' is not distinct from p->'amount' and x->'clientId' is not distinct from p->'clientId' and x->'saleKind' is not distinct from p->'saleKind' and x->'saleStatus' is not distinct from p->'saleStatus') then continue; end if;
 k:='cert11-'||(p->>'id');
 if p->>'saleStatus'<>'done' or p->>'id' is null or jsonb_array_length(p->'redemption'->'lines')<1 then raise exception 'INVALID_CRM_STATE: certificate';end if;
 select sum((x->>'amount')::numeric) into covered from jsonb_array_elements(p->'redemption'->'lines') x;
 points:=floor(greatest(0,(p->>'amount')::numeric-covered));
 if covered>(p->>'amount')::numeric and not exists(select from jsonb_array_elements(new.data->'payments') x where x->>'id'='extra-'||(p->>'id') and (x->>'amount')::numeric=covered-(p->>'amount')::numeric) then raise exception 'INVALID_CRM_STATE: missing supplement';end if;
 select floor(coalesce(sum((x->>'supplement')::numeric),0)*s.accrual_percent/100/greatest(s.rubles_per_point,1)) into extra from public.loyalty_settings s cross join jsonb_array_elements(p->'redemption'->'lines') x where s.singleton and s.enabled and private.krug_loyalty_eligible(x->>'serviceId',x->>'service') group by s.accrual_percent,s.rubles_per_point;
 points:=points+coalesce(extra,0);
 if points=0 then continue;end if;
 select value into strict c from jsonb_array_elements(new.data->'clients') where value->>'id'=p->>'clientId';
 select id into cid from public.clients where merged_into_client_id is null and (legacy_crm_id=c->>'id' or id::text=c->>'miniAppClientId');
 if cid is null then
 nick:=lower(ltrim(trim(c->>'telegram'),'@'));
 if nick !~ '^[a-z0-9_]{5,32}$' then nick:=null;end if;
 insert into public.clients(name,telegram_username,legacy_crm_id,manual_origin) values(c->>'name',nick,c->>'id',true) returning id into cid;
 end if;
 insert into public.loyalty_transactions(client_id,amount_points,crm_booking_key,kind,reason,created_by) values(cid,points,k,'manual_accrual','Сертификат и доплата','CRM') on conflict(crm_booking_key) do nothing;
 end loop;
 return new;
end $$;
drop trigger if exists krug_cert11 on public.crm_shared_state;
create trigger krug_cert11 after update of data on public.crm_shared_state for each row execute function private.krug_cert11();
