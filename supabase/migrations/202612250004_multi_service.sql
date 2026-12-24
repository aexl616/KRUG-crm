do $m$
declare src text;
begin
 select pg_get_functiondef('private.krug_accrue_crm_booking()'::regprocedure) into src;
 if position('studioLines' in src)=0 then
 src:=replace(src,$old$if not private.krug_loyalty_eligible(b->>'serviceId',coalesce(b->>'serviceName',b->>'service')) then continue; end if;$old$,
 $new$if jsonb_typeof(b->'studioLines')='array' and jsonb_array_length(b->'studioLines')>0 then
    b:=jsonb_set(b,'{amount}',to_jsonb(least((b->>'amount')::numeric, (select coalesce(sum(greatest(0,(l->>'amount')::numeric)),0) from jsonb_array_elements(b->'studioLines') l where private.krug_loyalty_eligible(l->>'serviceId',l->>'service')))));
   elsif not private.krug_loyalty_eligible(b->>'serviceId',coalesce(b->>'serviceName',b->>'service')) then continue; end if;$new$);
 if position('studioLines' in src)=0 then raise exception 'Unexpected loyalty function';end if;
 execute src;
 end if;
end $m$;
