-- Official crowd benchmarks around the crossings. None of this is about people: counts, levels and bus positions only.
--  - LTA Passenger Volume by Bus Stops (monthly): hourly tap-ins/outs at our SG stops -> "usual crowd" per stop
--  - LTA Bus Arrival: seat/standing load of the next buses at our boarding stops (every 2 min)
--  - LTA Platform Crowd Density: real-time + forecast crowd level at nearby MRT stations (every 10 min / daily)
--  - data.gov.my GTFS Realtime (BAS.MY Johor): bus count and speed around JB CIQ (every 2 min, stored as a road route)

create table stop_volume (                    -- latest month only
  lta_code text not null,
  day_type text not null check (day_type in ('weekday', 'weekend')),   -- LTA: weekends include public holidays
  hour smallint not null check (hour between 0 and 23),
  tap_in int not null,
  tap_out int not null,
  month text not null,                         -- YYYYMM
  primary key (lta_code, day_type, hour)
);
create table bus_load (                       -- 48 h
  lta_code text not null,
  service text not null,
  at timestamptz not null,
  load text not null check (load in ('SEA', 'SDA', 'LSD')),   -- seats / standing / limited standing
  eta_min real,
  primary key (lta_code, service, at)
);
create table mrt_crowd (                      -- 48 h
  station text not null,                      -- LTA station code, e.g. NS7
  at timestamptz not null,
  level text not null check (level in ('l', 'm', 'h')),
  primary key (station, at)
);
alter table stop_volume enable row level security;
alter table bus_load enable row level security;
alter table mrt_crowd enable row level security;
revoke all on table stop_volume, bus_load, mrt_crowd from anon, authenticated;

-- what the Worker should poll: LTA stop codes with the cross-border services that board there
create or replace function crowd_targets() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', code, 'services', services)), '[]') from (
    select s.lta_code code, jsonb_agg(distinct l->>'route') services
    from journey_options o cross join jsonb_array_elements(o.legs) l join stops s on s.id = l->>'z'
    where l->>'t' = 'wait' and s.lta_code is not null
    group by s.lta_code) x
$$;

-- Worker only. p = {"bus": [{"code","service","load","eta"}], "mrt": [{"station","level"}],
--                   "mrt_forecast": {...} (optional, stored as-is), "jb": {"kmh": 18.5, "n": 12}}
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
  for e in select * from jsonb_array_elements(coalesce(p->'mrt', '[]')) loop
    if e->>'level' in ('l', 'm', 'h') and e->>'station' ~ '^[A-Z]{2}[0-9]{1,2}$' then
      insert into mrt_crowd (station, at, level) values (e->>'station', t, e->>'level') on conflict do nothing;
    end if;
  end loop;
  if p ? 'mrt_forecast' then
    insert into app_config (key, value) values ('mrt_forecast', jsonb_build_object('at', now(), 'v', p->'mrt_forecast'))
    on conflict (key) do update set value = excluded.value;
  end if;
  -- JB side: median speed of BAS.MY buses near JB CIQ, kept with the road data (hourly rollup + baseline for free)
  if jsonb_typeof(p->'jb'->'kmh') = 'number' and (p->'jb'->>'n')::int >= 3 then
    insert into road_samples (route, at, minutes) values ('jb_ciq_bus_kmh', t, greatest((p->'jb'->>'kmh')::real, 1))
    on conflict (route, at) do update set minutes = excluded.minutes;
  end if;
end $$;

-- GitHub Action (monthly) only. rows: [{"code","day_type","hour","in","out"}]
create or replace function ingest_stop_volume(p_month text, p_rows jsonb) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  if p_month !~ '^[0-9]{6}$' then raise exception 'bad month'; end if;
  delete from stop_volume where true;
  insert into stop_volume (lta_code, day_type, hour, tap_in, tap_out, month)
  select r->>'code', r->>'day_type', (r->>'hour')::smallint, (r->>'in')::int, (r->>'out')::int, p_month
  from jsonb_array_elements(p_rows) r
  where r->>'day_type' in ('weekday', 'weekend') and (r->>'hour')::int between 0 and 23
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- "how busy is this stop usually at this hour": tap-ins vs the stop's median busy hour, 0.6–2.5
create or replace function stop_volume_factor(p_code text, p_dow int, p_hr int) returns real
language sql stable security definer set search_path = public, pg_temp as $$
  with v as (select hour, tap_in from stop_volume
             where lta_code = p_code and day_type = case when p_dow in (0, 6) then 'weekend' else 'weekday' end)
  select least(greatest((select tap_in from v where hour = p_hr)::real
         / nullif((select percentile_cont(0.5) within group (order by tap_in) from v where tap_in > 0), 0), 0.6), 2.5)::real
$$;

-- latest load per (stop, service) within 5 min: the first bus's load
create or replace function bus_load_now(p_code text, p_service text) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select load from bus_load where lta_code = p_code and service = p_service and at > now() - interval '5 minutes'
  order by at desc, eta_min nulls last limit 1
$$;

-- ---------- estimate_journeys: bus waits use stop volume + live load when no one has reported ----------
create or replace function estimate_journeys() returns void
language plpgsql security definer set search_path = public as $$
declare
  o record; leg jsonb; r record;
  peak boolean := is_peak(sg_now());
  v_dow int := extract(dow from sg_now());
  v_edow int := effective_dow(sg_now()::date);
  v_hr int := extract(hour from sg_now());
  tod text := to_char(sg_now(), 'HH24:MI');
  total real; m real; n int; reports int; srcs text[]; legs_out jsonb; src text;
  worst jsonb; worst_min real; unavailable text; live_ciq boolean;
  hwv real; zl record; b_dwell real; typ real; pl record; rr real; code text; vf real; ld text;
begin
  for o in select * from journey_options loop
    total := 0; reports := 0; srcs := '{}'; legs_out := '[]'; worst := null; worst_min := -1; unavailable := null; live_ciq := false;
    for leg in select value from jsonb_array_elements(o.legs) loop
      m := null; n := 0; src := 'timetable';
      if leg->>'t' = 'wait' then
        select * into r from routes where id = leg->>'route';
        if r.peak_only and not peak then unavailable := 'peak_only';
        elsif r.first_bus is not null and r.last_bus is not null and not (
          (r.first_bus <= r.last_bus and tod between r.first_bus and r.last_bus) or
          (r.first_bus > r.last_bus and (tod >= r.first_bus or tod <= r.last_bus)) or r.last_bus = '00:00' and tod >= r.first_bus) then
          unavailable := 'not_running';
        end if;
        hwv := case when peak then (leg->'hw'->>'peak')::real else (leg->'hw'->>'off')::real end;
        select typical_wait_min, n_samples, level into zl from stop_live where stop_id = leg->>'z';
        if zl.typical_wait_min is not null and zl.typical_wait_min < 180 then
          m := zl.typical_wait_min; n := zl.n_samples; src := 'live';
        else
          m := greatest(hwv, 1) / 2 * case coalesce(zl.level, 3) when 4 then 1.6 when 5 then 2.4 else 1 end;
          select lta_code into code from stops where id = leg->>'z';
          if code is not null then
            -- a busier-than-usual stop hour means more people ahead of you in the queue
            vf := stop_volume_factor(code, v_edow, v_hr);
            if vf is not null and vf > 1.2 then m := m * (1 + (vf - 1) * 0.5); src := 'benchmark'; end if;
            -- a full next bus means you probably wait for the one after
            ld := bus_load_now(code, leg->>'route');
            if ld = 'LSD' then m := m + greatest(hwv, 1) * 0.8; src := 'benchmark';
            elsif ld = 'SDA' then m := m + greatest(hwv, 1) * 0.2; src := 'benchmark'; end if;
          end if;
        end if;
      elsif leg->>'t' = 'ride' then
        m := (leg->>'min')::real;
      elsif leg->>'t' in ('ciq', 'bridge') then
        select dwell_p50, n_exits into zl from zone_live where zone_id = leg->>'z';
        if zl.dwell_p50 is not null and zl.dwell_p50 < 240 then
          m := zl.dwell_p50; n := zl.n_exits; src := 'live';
          if leg->>'t' = 'ciq' then live_ciq := true; end if;
        else
          select dwell_p50 into b_dwell from zone_baseline where zone_id = leg->>'z' and dow = v_dow and hour = v_hr;
          select typical_dwell_min, direction, country, crossing into pl from places where id = leg->>'z';
          if b_dwell is not null then m := b_dwell; src := 'history';
          else m := coalesce((leg->>'min')::real, pl.typical_dwell_min, 10) * prior_factor(pl.direction, v_edow, v_hr); src := 'estimate'; end if;
          if pl.direction = 'sg_to_jb' and pl.country in ('SG', 'BORDER') then
            rr := road_ratio(case pl.crossing when 'causeway' then 'bke_woodlands' else 'aye_tuas' end);
            if rr is not null and rr > 1.2 then
              m := m * least(1 + (rr - 1) * 1.5, 3);
              if src <> 'live' then src := 'road'; end if;
            end if;
          end if;
        end if;
      else
        m := (leg->>'min')::real;
      end if;
      m := round(greatest(m, 0)::numeric, 1);
      total := total + m;
      reports := reports + n;
      if not src = any (srcs) then srcs := srcs || src; end if;
      legs_out := legs_out || jsonb_build_array(jsonb_build_object('t', leg->>'t', 'z', leg->>'z', 'm', m, 's', src));
      if leg->>'t' in ('ciq', 'wait') and m > worst_min then
        worst_min := m; worst := jsonb_build_object('t', leg->>'t', 'z', leg->>'z', 'm', round(m));
      end if;
    end loop;

    insert into journey_live as jl (option_id, computed_at, total_min, legs, confidence, reports, sources, reason)
    values (o.id, now(),
      case when unavailable is null and total between 5 and 600 then round(total::numeric) end,
      legs_out,
      case when reports >= 15 and live_ciq then 'high' when reports >= 5 or 'history' = any (srcs) or 'road' = any (srcs) then 'medium' else 'low' end,
      reports, srcs,
      case when unavailable is not null then jsonb_build_object('t', unavailable) else worst end)
    on conflict (option_id) do update set computed_at = excluded.computed_at, total_min = excluded.total_min, legs = excluded.legs,
      confidence = excluded.confidence, reports = excluded.reports, sources = excluded.sources, reason = excluded.reason;

    if o.headline is not null and unavailable is null and total between 5 and 600
       and (live_ciq or 'history' = any (srcs) or 'road' = any (srcs)) then
      insert into journey_samples (journey, at, total_min) values (o.headline, date_trunc('minute', now()), round(total::numeric, 1))
      on conflict do nothing;
    end if;
  end loop;
end $$;

-- ---------- retention ----------
create or replace function purge_old() returns void
language sql security definer set search_path = public as $$
  delete from visits where entered_at < now() - interval '48 hours';
  delete from sessions where expires_at < now() - interval '1 hour';
  delete from journey_samples where at < now() - interval '48 hours';
  delete from bus_departures where departed_at < now() - interval '48 hours';
  delete from hourly_rollups where hour < now() - interval '2 years';
  delete from journey_hourly where hour < now() - interval '2 years';
  delete from retired_ids where retired_at < now() - interval '7 days';
  delete from road_samples where at < now() - interval '48 hours';
  delete from road_hourly where hour < now() - interval '2 years';
  delete from bus_load where at < now() - interval '48 hours';
  delete from mrt_crowd where at < now() - interval '48 hours';
$$;

-- ---------- published: stops.json gains live bus load + usual volume ----------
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
    -- stop id -> {service: [load, eta_min]} for the next bus, from LTA Bus Arrival (≤ 5 min old)
    'load', (select coalesce(jsonb_object_agg(stop_id, svc), '{}') from (
               select s.id stop_id, jsonb_object_agg(b.service, jsonb_build_array(b.load, round(b.eta_min::numeric))) svc
               from stops s join lateral (
                 select distinct on (service) service, load, eta_min from bus_load
                 where lta_code = s.lta_code and at > now() - interval '5 minutes'
                 order by service, at desc, eta_min nulls last) b on true
               group by s.id) x),
    -- stop id -> {"weekday": [24 tap-ins], "weekend": [...], "month": "YYYYMM"} from LTA Passenger Volume
    'volume', (select coalesce(jsonb_object_agg(s.id, v.doc), '{}') from stops s join lateral (
                 select jsonb_build_object('month', max(month),
                   'weekday', (select jsonb_agg(coalesce((select tap_in from stop_volume w where w.lta_code = s.lta_code and w.day_type = 'weekday' and w.hour = h), 0) order by h) from generate_series(0, 23) h),
                   'weekend', (select jsonb_agg(coalesce((select tap_in from stop_volume w where w.lta_code = s.lta_code and w.day_type = 'weekend' and w.hour = h), 0) order by h) from generate_series(0, 23) h)) doc
                 from stop_volume sv where sv.lta_code = s.lta_code having count(*) > 0) v on true),
    -- MRT station -> latest crowd level (≤ 20 min old)
    'mrt', (select coalesce(jsonb_object_agg(station, level), '{}') from (
              select distinct on (station) station, level from mrt_crowd where at > now() - interval '20 minutes'
              order by station, at desc) m))
$$;

do $$
declare f text;
begin
  foreach f in array array['crowd_targets()', 'ingest_crowd(jsonb)', 'ingest_stop_volume(text, jsonb)',
                           'stop_volume_factor(text, int, int)', 'bus_load_now(text, text)', 'build_stops()'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
