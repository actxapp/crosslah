-- Live arrivals for the LTA-run cross-border routes (160, 170, 170X, 950) at every stop they call at, JB side included.
-- LTA Bus Arrival gives the next 3 buses per service: arrival time, seats/standing/full, and whether it is GPS-tracked.
-- Causeway Link, Transtar, SJE and WTS do not publish live data (not in LTA DataMall or data.gov.my), so they get none.
-- Also: correct stop codes, and keep 3 months of LTA Passenger Volume (the import used to keep only the latest).

-- 1. boarding-side LTA code per stop (used for "usual busyness" and the bus volume import)
update stops set lta_code = v.code from (values
  ('st_kranji_mrt', '45131'),    -- Opp Kranji Stn (towards JB); 45139 is the stop for buses coming from JB
  ('st_newton', '40031'),        -- Newton FC; 40011 was Little India Stn Exit A
  ('st_jth_int', '29009'),       -- Jurong Town Hall Int; 28009 was Jurong East Int
  ('st_woodlands_int', '47009'), -- Woodlands Temp Int (950 terminus); 46008 was Woodlands Int
  ('st_marsiling', '46529'),     -- Opp Marsiling Stn (950 towards JB)
  ('st_bsi_bay_jb', '46211'),    -- Johor Bahru Checkpt, after JB immigration
  ('st_bsi_bay_sg', '46219'),    -- Johor Bahru Checkpt, towards Singapore
  ('st_jb_sentral', '47711'),    -- JB Sentral Bus Ter
  ('st_larkin', '46239')         -- Larkin Ter
) v(id, code) where stops.id = v.id;

-- 2. LTA code per stop and direction, for arrivals (some stops are on opposite sides of the road)
create table stop_codes (
  stop_id text not null references stops(id) on delete cascade,
  direction text not null check (direction in ('sg_to_jb', 'jb_to_sg')),
  lta_code text not null check (lta_code ~ '^[0-9]{5}$'),
  primary key (stop_id, direction)
);
alter table stop_codes enable row level security;
revoke all on table stop_codes from anon, authenticated;
insert into stop_codes (stop_id, direction, lta_code) values
  ('st_queen_st', 'sg_to_jb', '01109'), ('st_queen_st', 'jb_to_sg', '01109'),
  ('st_newton', 'sg_to_jb', '40031'), ('st_newton', 'jb_to_sg', '40039'),
  ('st_jth_int', 'sg_to_jb', '29009'), ('st_jth_int', 'jb_to_sg', '29009'),
  ('st_kranji_mrt', 'sg_to_jb', '45131'), ('st_kranji_mrt', 'jb_to_sg', '45139'),
  ('st_woodlands_int', 'sg_to_jb', '47009'), ('st_woodlands_int', 'jb_to_sg', '47009'),
  ('st_marsiling', 'sg_to_jb', '46529'), ('st_marsiling', 'jb_to_sg', '46521'),
  ('st_wdl_bay_jb', 'sg_to_jb', '46101'),
  ('st_wdl_bay_sg', 'jb_to_sg', '46109'),
  ('st_bsi_bay_jb', 'sg_to_jb', '46211'),
  ('st_bsi_bay_sg', 'jb_to_sg', '46219'),
  ('st_jb_sentral', 'sg_to_jb', '47711'), ('st_jb_sentral', 'jb_to_sg', '47711'),
  ('st_larkin', 'sg_to_jb', '46239'), ('st_larkin', 'jb_to_sg', '46239');

-- 3. the next 3 buses per (stop code, service), replaced every poll. buses: [[arrival_epoch_s, load, gps 0|1], ...]
create table bus_next (
  lta_code text not null,
  service text not null,
  at timestamptz not null,
  buses jsonb not null,
  primary key (lta_code, service)
);
alter table bus_next enable row level security;
revoke all on table bus_next from anon, authenticated;

-- 4. what the Worker polls (code + LTA services calling there) and what the volume import keeps (every code)
create or replace function crowd_targets() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', code, 'services', services) order by code), '[]') from (
    select sc.lta_code code, jsonb_agg(distinct rp.route_id) services
    from stop_codes sc
    join route_patterns rp on rp.direction = sc.direction
      and exists (select 1 from jsonb_array_elements(rp.calls) c where c->>'z' = sc.stop_id)
    join routes r on r.id = rp.route_id and r.operator in ('SBS Transit', 'SMRT')
    group by sc.lta_code
    union all
    select distinct s.lta_code, '[]'::jsonb from stops s
    where s.lta_code is not null and s.lta_code not in (select lta_code from stop_codes)
  ) x
$$;

-- 5. ingest: p.next = [{"code","service","buses": [[epoch_s, "SEA"|"SDA"|"LSD", 0|1], ... ≤ 3]}]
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
        select coalesce(jsonb_agg(jsonb_build_array((b->>0)::bigint, b->>1, case when (b->>2)::int = 1 then 1 else 0 end) order by (b->>0)::bigint), '[]')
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

-- 6. Passenger Volume: keep the latest 3 months (the typical-week pattern averages them); readers use the latest
alter table stop_volume drop constraint stop_volume_pkey;
alter table stop_volume add primary key (lta_code, day_type, hour, month);

create or replace function ingest_stop_volume(p_month text, p_rows jsonb) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  if p_month !~ '^[0-9]{6}$' then raise exception 'bad month'; end if;
  delete from stop_volume where month = p_month;
  insert into stop_volume (lta_code, day_type, hour, tap_in, tap_out, month)
  select r->>'code', r->>'day_type', (r->>'hour')::smallint, (r->>'in')::int, (r->>'out')::int, p_month
  from jsonb_array_elements(p_rows) r
  where r->>'day_type' in ('weekday', 'weekend') and (r->>'hour')::int between 0 and 23
  on conflict do nothing;
  get diagnostics n = row_count;
  delete from stop_volume where month not in (select distinct month from stop_volume order by month desc limit 3);
  return n;
end $$;

create or replace function stop_volume_factor(p_code text, p_dow int, p_hr int) returns real
language sql stable security definer set search_path = public, pg_temp as $$
  with v as (select hour, tap_in from stop_volume
             where lta_code = p_code and day_type = case when p_dow in (0, 6) then 'weekend' else 'weekday' end
               and month = (select max(month) from stop_volume where lta_code = p_code))
  select least(greatest((select tap_in from v where hour = p_hr)::real
         / nullif((select percentile_cont(0.5) within group (order by tap_in) from v where tap_in > 0), 0), 0.6), 2.5)::real
$$;

-- 7. published stops.json gains "next": stop id -> direction -> service -> [[arrival_epoch_s, load, gps], ...]
create or replace function build_stops() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'generated_at', now(),
    'computed_at', (select max(computed_at) from stop_live),
    -- stop: [waiting|null, level|null, typical_wait|null, last_departure_epoch_s|null, route_guess|null]
    'stops', (select coalesce(jsonb_object_agg(sl.stop_id, jsonb_build_array(sl.waiting, sl.level, sl.typical_wait_min,
                 extract(epoch from sl.last_departure_at)::bigint, sl.last_departure_route)), '{}')
              from stop_live sl join stops s on s.id = sl.stop_id
              where s.tier = 1 or not sl.suppressed or sl.last_departure_at is not null),
    -- stop id -> {service: [load, eta_min]} for the next bus at the boarding-side code (≤ 5 min old)
    'load', (select coalesce(jsonb_object_agg(stop_id, svc), '{}') from (
               select s.id stop_id, jsonb_object_agg(b.service, jsonb_build_array(b.load, round(b.eta_min::numeric))) svc
               from stops s join lateral (
                 select distinct on (service) service, load, eta_min from bus_load
                 where lta_code = s.lta_code and at > now() - interval '5 minutes'
                 order by service, at desc, eta_min nulls last) b on true
               group by s.id) x),
    'next', (select coalesce(jsonb_object_agg(stop_id, dirs), '{}') from (
               select stop_id, jsonb_object_agg(direction, svc) dirs from (
                 select sc.stop_id, sc.direction, jsonb_object_agg(bn.service, bn.buses) svc
                 from stop_codes sc join bus_next bn on bn.lta_code = sc.lta_code
                 where bn.at > now() - interval '5 minutes' and jsonb_array_length(bn.buses) > 0
                   and exists (select 1 from route_patterns rp where rp.route_id = bn.service and rp.direction = sc.direction
                               and exists (select 1 from jsonb_array_elements(rp.calls) c where c->>'z' = sc.stop_id))
                 group by sc.stop_id, sc.direction) d
               group by stop_id) x),
    -- stop id -> {"weekday": [24 tap-ins], "weekend": [...], "month": "YYYYMM"} from LTA Passenger Volume (latest month)
    'volume', (select coalesce(jsonb_object_agg(s.id, v.doc), '{}') from stops s join lateral (
                 select jsonb_build_object('month', m.month,
                   'weekday', (select jsonb_agg(coalesce((select tap_in from stop_volume w where w.lta_code = s.lta_code and w.month = m.month and w.day_type = 'weekday' and w.hour = h), 0) order by h) from generate_series(0, 23) h),
                   'weekend', (select jsonb_agg(coalesce((select tap_in from stop_volume w where w.lta_code = s.lta_code and w.month = m.month and w.day_type = 'weekend' and w.hour = h), 0) order by h) from generate_series(0, 23) h)) doc
                 from (select max(month) as month from stop_volume sv where sv.lta_code = s.lta_code) m where m.month is not null) v on true),
    -- MRT station -> latest crowd level (≤ 20 min old)
    'mrt', (select coalesce(jsonb_object_agg(station, level), '{}') from (
              select distinct on (station) station, level from mrt_crowd where at > now() - interval '20 minutes'
              order by station, at desc) m))
$$;

do $$
declare f text;
begin
  foreach f in array array['crowd_targets()', 'ingest_crowd(jsonb)', 'ingest_stop_volume(text, jsonb)',
                           'stop_volume_factor(text, int, int)', 'build_stops()'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
