-- Keep where each GPS-tracked bus is (LTA Bus Arrival lat/lng) and whether it is wheelchair-accessible, so the app can
-- show buses on the Causeway and on the map. Vehicles only: LTA publishes no plate or trip id, and nothing about riders.
-- bus_next.buses element: [arrival_epoch_s, load, gps 0|1, lat|null, lng|null, wab 0|1|null]
create or replace function ingest_crowd(p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare e jsonb; t timestamptz := date_trunc('minute', now());
begin
  for e in select * from jsonb_array_elements(coalesce(p->'bus', '[]')) loop
    if e->>'load' in ('SEA', 'SDA', 'LSD') and e->>'code' ~ '^[0-9]{5}$' then
      insert into bus_load (lta_code, service, at, load, eta_min)
      values (e->>'code', left(e->>'service', 8), t, e->>'load', (e->>'eta')::real)
      on conflict do nothing;
    end if;
  end loop;
  for e in select * from jsonb_array_elements(coalesce(p->'next', '[]')) loop
    if e->>'code' ~ '^[0-9]{5}$' and e->>'service' ~ '^[0-9A-Z]{1,6}$' and jsonb_typeof(e->'buses') = 'array' then
      insert into bus_next (lta_code, service, at, buses)
      values (e->>'code', e->>'service', now(), (
        select coalesce(jsonb_agg(jsonb_build_array(
                 (b->>0)::bigint, b->>1, case when (b->>2)::int = 1 then 1 else 0 end,
                 -- position only for GPS-tracked buses inside Singapore + southern Johor
                 case when (b->>2)::int = 1 and jsonb_typeof(b->3) = 'number' and (b->>3)::numeric between 1.15 and 1.6
                           and (b->>4)::numeric between 103.5 and 104.1 then round((b->>3)::numeric, 5) end,
                 case when (b->>2)::int = 1 and jsonb_typeof(b->3) = 'number' and (b->>3)::numeric between 1.15 and 1.6
                           and (b->>4)::numeric between 103.5 and 104.1 then round((b->>4)::numeric, 5) end,
                 case (b->>5) when '1' then 1 when '0' then 0 end)
               order by (b->>0)::bigint), '[]')
        from (select b from jsonb_array_elements(e->'buses') b limit 3) x
        where jsonb_typeof(b->0) = 'number' and b->>1 in ('SEA', 'SDA', 'LSD')))
      on conflict (lta_code, service) do update set at = excluded.at, buses = excluded.buses;
    end if;
  end loop;
  for e in select * from jsonb_array_elements(coalesce(p->'mrt', '[]')) loop
    if e->>'level' in ('l', 'm', 'h') and e->>'station' ~ '^[A-Z]{2}[0-9]{1,2}$' then
      insert into mrt_crowd (station, at, level) values (e->>'station', t, e->>'level') on conflict do nothing;
    end if;
  end loop;
  if p ? 'mrt_forecast' then
    insert into app_config (key, value) values ('mrt_forecast', jsonb_build_object('at', now(), 'v', p->'mrt_forecast'))
    on conflict (key) do update set value = excluded.value;
  end if;
  if jsonb_typeof(p->'jb'->'kmh') = 'number' and (p->'jb'->>'n')::int >= 3 then
    insert into road_samples (route, at, minutes) values ('jb_ciq_bus_kmh', t, greatest((p->'jb'->>'kmh')::real, 1))
    on conflict (route, at) do update set minutes = excluded.minutes;
  end if;
end $$;

revoke all on function ingest_crowd(jsonb) from public, anon, authenticated;
grant execute on function ingest_crowd(jsonb) to service_role;
