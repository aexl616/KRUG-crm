-- The CRM uses a single payment per remote order. Cancellation zeros its financial
-- allocation but keeps the original order price and saved allocation for restoration.
create or replace function private.krug_remote_rescale_snapshot(s jsonb,total numeric)
returns jsonb language plpgsql immutable set search_path='' as $$
declare allocations jsonb; r jsonb; n int; i int:=0; weight numeric; left_amount numeric:=round(total,2); part numeric; result jsonb:='[]';
begin
 allocations:=coalesce(s->'allocations','[]'::jsonb);
 if jsonb_typeof(allocations)<>'array' then allocations:='[]';end if;
 select count(*),coalesce(sum((a->>'percent')::numeric),0) into n,weight from jsonb_array_elements(allocations) a;
 for r in select value from jsonb_array_elements(allocations) loop
   i:=i+1;
   part:=case when i=n then left_amount when weight>0 then round(total*(r->>'percent')::numeric/weight,2) else 0 end;
   left_amount:=left_amount-part;
   result:=result||jsonb_build_array(r||jsonb_build_object('amount',part));
 end loop;
 return coalesce(s,'{}')||jsonb_build_object('version',1,'amount',round(total,2),'allocations',result,'categoryId',coalesce(s->>'categoryId','online'));
end $$;

create or replace function private.krug_remote_prepayment() returns trigger
language plpgsql security definer set search_path='' as $$
declare p jsonb; s jsonb; prior jsonb; result jsonb:='[]'; total numeric; cancelled boolean; d jsonb;
begin
 if tg_op='UPDATE' and new.data->'payments' is not distinct from old.data->'payments' and coalesce(new.updated_by,'')<>'migration:0162' then return new; end if;
 if jsonb_typeof(new.data->'payments') is distinct from 'array' then return new;end if;
 d:=new.data;
 for p in select value from jsonb_array_elements(d->'payments') loop
   if p->>'saleKind'='remote' then
     total:=round(coalesce(nullif(p->>'orderAmount',''),nullif(p->>'amount',''),'0')::numeric,2);
     if total<=0 or total>10000000 then raise exception 'INVALID_CRM_STATE: remote order amount';end if;
     cancelled:=coalesce(p->>'saleStatus','active')='cancelled';
     s:=coalesce(p->'saleDistributionSnapshot',p->'distributionSnapshot');
     if jsonb_typeof(s->'allocations') is distinct from 'array' or jsonb_array_length(s->'allocations')=0 then
       -- Legacy unpaid order has no allocation. Reuse the latest paid snapshot
       -- for the same service and category, rather than inventing wallet rules.
       select coalesce(x->'saleDistributionSnapshot',x->'distributionSnapshot') into prior
       from jsonb_array_elements(d->'payments') x
       where x->>'id'<>p->>'id' and x->>'serviceId'=p->>'serviceId' and x->>'saleKind'='remote'
         and coalesce(x->>'saleStatus','active')<>'cancelled'
         and coalesce(x->>'salePaid','true')='true'
         and coalesce(x->'saleDistributionSnapshot',x->'distributionSnapshot')->>'categoryId'=coalesce(s->>'categoryId','online')
         and jsonb_array_length(coalesce(coalesce(x->'saleDistributionSnapshot',x->'distributionSnapshot')->'allocations','[]'))>0
       order by x->>'date' desc limit 1;
       if prior is not null then s:=prior;end if;
     end if;
     if s is null or jsonb_typeof(s->'allocations') is distinct from 'array' or jsonb_array_length(s->'allocations')=0 then raise exception 'INVALID_CRM_STATE: remote order allocation'; end if;
     if coalesce(s->>'amount','0')::numeric<>total then s:=private.krug_remote_rescale_snapshot(s,total);end if;
     p:=p||jsonb_build_object('orderAmount',total,'salePaid',not cancelled,'amount',case when cancelled then 0 else total end,
       'saleDistributionSnapshot',s,'distributionSnapshot',case when cancelled then private.krug_remote_rescale_snapshot(s,0) else s end);
   end if;
   result:=result||jsonb_build_array(p);
 end loop;
 new.data:=jsonb_set(new.data,'{payments}',result);
 return new;
end $$;
drop trigger if exists krug_remote_prepayment on public.crm_shared_state;
create trigger krug_remote_prepayment before insert or update of data on public.crm_shared_state for each row execute function private.krug_remote_prepayment();
update public.crm_shared_state set data=data,version=version+1,updated_at=now(),updated_by='migration:0162' where singleton;
