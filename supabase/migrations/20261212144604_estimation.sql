-- Aggregation & estimation. All run by pg_cron (see 20261212000005_cron.sql); none are callable by anon.

create or replace function sg_now() returns timestamp language sql stable as $$ select now() at time zone 'Asia/Singapore' $$;
create or replace function k_for(p_tier smallint) returns int language sql stable as $$
  select coalesce((select (value->>p_tier::text)::int from app_config where key = 'k_anonymity'), 5)
$$;
create or replace function level_of(ratio real) returns smallint language sql immutable as $$
  select case when ratio is null then null when ratio < 0.6 then 1 when ratio < 0.9 then 2
              when ratio < 1.25 then 3 when ratio < 1.75 then 4 else 5 end::smallint
$$;
create or replace function is_peak(t timestamp) returns boolean language sql immutable as $$
  select extract(isodow from t) <= 5 and (extract(hour from t) between 6 and 9 or extract(hour from t) between 17 and 20)
$$;

-- ---------- every minute: zones ----------
create or replace function refresh_zone_live() returns void
language sql security definer set search_path = public as $$
  with t as (select extract(dow from sg_now())::int dow, extract(hour from sg_now())::int hr),
  act as (
    select zone_id, count(*)::int n from visits
    where exited_at is null and last_seen_at > now() - interval '6 minutes' and entered_at > now() - interval '4 hours'
    group by zone_id),
  dw as (
    select zone_id, count(*)::int n,
      percentile_cont(0.5) within group (order by extract(epoch from exited_at - entered_at) / 60) p50,
      percentile_cont(0.8) within group (order by extract(epoch from exited_at - entered_at) / 60) p80
    from visits
    where exited_at > now() - interval '30 minutes'
      and exited_at - entered_at between interval '20 seconds' and interval '4 hours'   -- impossible values dropped
    group by zone_id),
  calc as (
    select z.id, z.tier, z.typical_dwell_min, k_for(z.tier) k, coalesce(a.n, 0) n_act, coalesce(d.n, 0) n_ex, d.p50, d.p80,
           b.active_p50, b.dwell_p50 b_dwell
    from zones z cross join t
    left join act a on a.zone_id = z.id
    left join dw d on d.zone_id = z.id
    left join zone_baseline b on b.zone_id = z.id and b.dow = t.dow and b.hour = t.hr)
  insert into zone_live as zl (zone_id, computed_at, active, dwell_p50, dwell_p80, n_exits, level, baseline_active, trend, suppressed)
  select id, now(),
    case when n_act >= k then n_act end,
    case when n_ex >= k then round(p50::numeric, 1) end,
    case when n_ex >= k then round(p80::numeric, 1) end,
    n_ex,
    case when n_act >= k or n_ex >= k then level_of(greatest(
        case when n_act >= k then n_act / greatest(coalesce(active_p50, n_act), 1) end,
        case when n_ex >= k then p50 / greatest(coalesce(b_dwell, typical_dwell_min), 1) end)::real) end,
    active_p50,
    0,
    not (n_act >= k or n_ex >= k)
  from calc
  on conflict (zone_id) do update set
    trend = case when excluded.active is null or zl.active is null then 0
                 when excluded.active - zl.active >= 2 then 1 when zl.active - excluded.active >= 2 then -1 else 0 end,
    computed_at = excluded.computed_at, active = excluded.active, dwell_p50 = excluded.dwell_p50, dwell_p80 = excluded.dwell_p80,
    n_exits = excluded.n_exits, level = excluded.level, baseline_active = excluded.baseline_active, suppressed = excluded.suppressed;
$$;

-- ---------- every 3 minutes: stops, inferred departures ----------
create or replace function refresh_stop_live() returns void
language plpgsql security definer set search_path = public as $$
begin
  -- several waiting devices leaving at vehicle speed within ~60 s => a bus left
  with ex as (
    select v.zone_id stop_id, v.exited_at,
      case when lag(v.exited_at) over w is null or v.exited_at - lag(v.exited_at) over w > interval '60 seconds' then 1 else 0 end brk
    from visits v join stops s on s.id = v.zone_id
    where v.exit_speed_bucket = 'vehicle' and v.exited_at > now() - interval '20 minutes'
      and v.exited_at - v.entered_at > interval '30 seconds'
    window w as (partition by v.zone_id order by v.exited_at)),
  g as (select *, sum(brk) over (partition by stop_id order by exited_at) grp from ex),
  cl as (select stop_id, min(exited_at) dep, count(*)::int n from g group by stop_id, grp having count(*) >= 3)
  insert into bus_departures (stop_id, departed_at, n_devices)
  select stop_id, dep, n from cl c
  where not exists (select 1 from bus_departures b where b.stop_id = c.stop_id and abs(extract(epoch from b.departed_at - c.dep)) < 90)
  on conflict do nothing;

  -- guess the route from the next zone those devices reach
  update bus_departures b set route_guess = x.route
  from (
    select b2.id, (
      select string_agg(distinct p.route_id, '/' order by p.route_id)
      from route_patterns p
      where exists (
        select 1 from jsonb_array_elements(p.calls) with ordinality c1(c, i)
        join jsonb_array_elements(p.calls) with ordinality c2(c, j) on c2.j > c1.i
        where c1.c->>'z' = b2.stop_id and c2.c->>'z' = nz.zone_id)) route
    from bus_departures b2
    cross join lateral (
      select v2.zone_id, count(*) n
      from visits v1
      join lateral (
        select zone_id from visits v
        where v.anon_id = v1.anon_id and v.entered_at > v1.exited_at and v.entered_at < v1.exited_at + interval '40 minutes'
        order by v.entered_at limit 1) v2 on true
      where v1.zone_id = b2.stop_id and v1.exit_speed_bucket = 'vehicle'
        and v1.exited_at between b2.departed_at - interval '5 seconds' and b2.departed_at + interval '70 seconds'
      group by v2.zone_id order by n desc limit 1) nz
    where b2.route_guess is null and b2.departed_at > now() - interval '60 minutes'
  ) x
  where b.id = x.id and x.route is not null;

  insert into stop_live as sl (stop_id, computed_at, waiting, level, typical_wait_min, n_samples, last_departure_at, last_departure_route, suppressed)
  select s.id, now(), zl.active, zl.level,
    case when coalesce(w.n, 0) >= k_for(s.tier) then round(w.p50::numeric, 1) end,
    coalesce(w.n, 0), d.departed_at, d.route_guess,
    coalesce(zl.suppressed, true) and coalesce(w.n, 0) < k_for(s.tier)
  from stops s
  left join zone_live zl on zl.zone_id = s.id
  left join (
    select zone_id, count(*)::int n,
      percentile_cont(0.5) within group (order by extract(epoch from exited_at - entered_at) / 60) p50
    from visits
    where exit_speed_bucket = 'vehicle' and exited_at > now() - interval '60 minutes'
      and exited_at - entered_at between interval '20 seconds' and interval '3 hours'
    group by zone_id) w on w.zone_id = s.id
  left join lateral (
    select departed_at, route_guess from bus_departures
    where stop_id = s.id and departed_at > now() - interval '3 hours'
    order by departed_at desc limit 1) d on true
  on conflict (stop_id) do update set
    computed_at = excluded.computed_at, waiting = excluded.waiting, level = excluded.level,
    typical_wait_min = excluded.typical_wait_min, n_samples = excluded.n_samples,
    last_departure_at = excluded.last_departure_at, last_departure_route = excluded.last_departure_route,
    suppressed = excluded.suppressed;
end $$;

-- ---------- every minute: journey options ----------
-- total = boarding wait + ride to checkpoint + departure CIQ + bay (shared queue) + bridge + arrival CIQ + bay + ride (+ connector)
create or replace function estimate_journeys() returns void
language plpgsql security definer set search_path = public as $$
declare
  o record; leg jsonb; r record;
  peak boolean := is_peak(sg_now());
  v_dow int := extract(dow from sg_now());
  v_hr int := extract(hour from sg_now());
  tod text := to_char(sg_now(), 'HH24:MI');
  total real; m real; n int; reports int; srcs text[]; legs_out jsonb; src text;
  worst jsonb; worst_min real; unavailable text; live_ciq boolean;
  hwv real; zl record; b_dwell real; typ real;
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
        end if;
      elsif leg->>'t' = 'ride' then
        m := (leg->>'min')::real;   -- camera adjustment: Phase 2 (vision); factor 1.0 for now
      elsif leg->>'t' in ('ciq', 'bridge') then
        select dwell_p50, n_exits into zl from zone_live where zone_id = leg->>'z';
        if zl.dwell_p50 is not null and zl.dwell_p50 < 240 then
          m := zl.dwell_p50; n := zl.n_exits; src := 'live';
          if leg->>'t' = 'ciq' then live_ciq := true; end if;
        else
          select dwell_p50 into b_dwell from zone_baseline where zone_id = leg->>'z' and dow = v_dow and hour = v_hr;
          select typical_dwell_min into typ from places where id = leg->>'z';
          if b_dwell is not null then m := b_dwell; src := 'history';
          else m := coalesce((leg->>'min')::real, typ, 10); src := 'default'; end if;
        end if;
      else  -- walk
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
      case when reports >= 15 and live_ciq then 'high' when reports >= 5 or 'history' = any (srcs) then 'medium' else 'low' end,
      reports, srcs,
      case when unavailable is not null then jsonb_build_object('t', unavailable) else worst end)
    on conflict (option_id) do update set computed_at = excluded.computed_at, total_min = excluded.total_min, legs = excluded.legs,
      confidence = excluded.confidence, reports = excluded.reports, sources = excluded.sources, reason = excluded.reason;

    if o.headline is not null and unavailable is null and total between 5 and 600 then
      insert into journey_samples (journey, at, total_min) values (o.headline, date_trunc('minute', now()), round(total::numeric, 1))
      on conflict do nothing;
    end if;
  end loop;
end $$;

-- ---------- hourly: compact rollups ----------
create or replace function rollup_hour(h timestamptz default date_trunc('hour', now()) - interval '1 hour') returns void
language sql security definer set search_path = public as $$
  with occ as (
    select zone_id, sum(extract(epoch from least(coalesce(exited_at, last_seen_at), h + interval '1 hour') - greatest(entered_at, h))) / 3600 active_avg
    from visits
    where entered_at < h + interval '1 hour' and coalesce(exited_at, last_seen_at) > h
    group by zone_id),
  ex as (
    select zone_id, count(*)::int n,
      percentile_cont(0.5) within group (order by extract(epoch from exited_at - entered_at) / 60) p50,
      percentile_cont(0.8) within group (order by extract(epoch from exited_at - entered_at) / 60) p80
    from visits
    where exited_at >= h and exited_at < h + interval '1 hour' and exited_at - entered_at between interval '20 seconds' and interval '4 hours'
    group by zone_id)
  insert into hourly_rollups (zone_id, hour, active_avg, dwell_p50, dwell_p80, n_exits)
  select coalesce(o.zone_id, e.zone_id), h, round(coalesce(o.active_avg, 0)::numeric, 2),
         round(e.p50::numeric, 1), round(e.p80::numeric, 1), coalesce(e.n, 0)
  from occ o full join ex e on e.zone_id = o.zone_id
  on conflict (zone_id, hour) do update set active_avg = excluded.active_avg, dwell_p50 = excluded.dwell_p50,
    dwell_p80 = excluded.dwell_p80, n_exits = excluded.n_exits;

  insert into journey_hourly (journey, hour, total_p50)
  select journey, h, round((percentile_cont(0.5) within group (order by total_min))::numeric, 1)
  from journey_samples where at >= h and at < h + interval '1 hour'
  group by journey
  on conflict (journey, hour) do update set total_p50 = excluded.total_p50;
$$;

-- ---------- daily: weekday+hour baselines over the last 8 weeks ----------
create or replace function refresh_baselines() returns void
language sql security definer set search_path = public as $$
  delete from zone_baseline where true;
  insert into zone_baseline (zone_id, dow, hour, active_p50, dwell_p50, samples)
  select zone_id, extract(dow from hour at time zone 'Asia/Singapore'), extract(hour from hour at time zone 'Asia/Singapore'),
    percentile_cont(0.5) within group (order by active_avg),
    percentile_cont(0.5) within group (order by dwell_p50) filter (where dwell_p50 is not null and n_exits >= 3),
    count(*)
  from hourly_rollups where hour > now() - interval '8 weeks'
  group by 1, 2, 3;
  delete from journey_baseline where true;
  insert into journey_baseline (journey, dow, hour, total_p50)
  select journey, extract(dow from hour at time zone 'Asia/Singapore'), extract(hour from hour at time zone 'Asia/Singapore'),
    percentile_cont(0.5) within group (order by total_p50)
  from journey_hourly where hour > now() - interval '8 weeks'
  group by 1, 2, 3;
$$;

-- ---------- retention ----------
create or replace function purge_old() returns void
language sql security definer set search_path = public as $$
  delete from visits where entered_at < now() - interval '48 hours';
  delete from sessions where expires_at < now() - interval '1 hour';
  delete from journey_samples where at < now() - interval '48 hours';
  delete from bus_departures where departed_at < now() - interval '48 hours';
  delete from hourly_rollups where hour < now() - interval '2 years';
  delete from journey_hourly where hour < now() - interval '2 years';
$$;

do $$
declare f text;
begin
  foreach f in array array['refresh_zone_live()', 'refresh_stop_live()', 'estimate_journeys()', 'rollup_hour(timestamptz)',
                           'refresh_baselines()', 'purge_old()', 'sg_now()', 'k_for(smallint)', 'level_of(real)', 'is_peak(timestamp)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
