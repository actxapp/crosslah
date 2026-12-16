-- Causeway bus-bridge minutes (LTA bus positions) as road routes; incidents rewritten only when sent.
create or replace function public.ingest_road(p jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare k text; v jsonb;
begin
  for k, v in select * from jsonb_each(coalesce(p->'routes', '{}')) loop
    if k in ('bke_woodlands', 'aye_tuas', 'cw_bus_sg_jb', 'cw_bus_jb_sg')
       and jsonb_typeof(v) = 'number' and (v::text)::real between 1 and 300 then
      insert into road_samples (route, at, minutes) values (k, date_trunc('minute', now()), (v::text)::real)
      on conflict (route, at) do update set minutes = excluded.minutes;
    end if;
  end loop;
  if p ? 'incidents' then
    insert into app_config (key, value)
    values ('road_incidents', jsonb_build_object('at', now(), 'items', coalesce(p->'incidents', '[]')))
    on conflict (key) do update set value = excluded.value;
  end if;
end $function$;
