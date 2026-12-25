-- One query for many rows, in place of one query per row (N+1). The results are the same; nothing new is stored.
--  * prior_day_factor(dir, dow, hr): the day adjustments of prior_factor, on their own (no table read), so the single and
--    the batch version share one set of numbers.
--  * effective_dows(days), prior_factors(dows), typical_totals(trips, dows), road_parts_usuals(trips): the batch versions
--    of effective_dow, prior_factor, typical_total and road_parts_usual. The single ones stay: the dashboard uses some.
--  * estimate_journeys (every minute): was about 4 lookups for each of ~1,100 legs and one insert per option; now one
--    statement that joins each table once.
--  * build_snapshot (every minute): best_time asked typical_total 48 times, road asked road_usual once per route.
--  * build_histories(trips): every history file in one call, for the Worker, which called build_history five times an
--    hour (each asked for 168 hours, three times over, one hour at a time). build_history stays, as a call for one trip.
--  * build_stops: 48 volume lookups per stop, and one bus_load read per stop.
--  * build_routes, road_flow: patterns and queues per route; effective_dow per day read.
--  * refresh_zone_live, refresh_stop_live: k_for (the minimum of 5 people) read once per tier, not once per zone.
--  * ingest_road, ingest_crowd: one insert per kind. ingest_visits: the retired ids and the known zones are read once
--    per batch; its writes still go one by one, because an "exit" must see the "enter" before it.
--  * ingest_cam_counts, log_jam_checks, log_answers, log_answer_trial: one insert for the batch; only if a row in it is
--    bad does the old row-by-row way run, which skips just that row.

-- ---------- shared batch helpers ----------
create or replace function public.prior_day_factor(p_dir text, p_dow int, p_hr int) returns numeric
language sql immutable set search_path = public, pg_temp as $$
  select case
    when p_dir = 'sg_to_jb' and p_dow = 5 and p_hr between 15 and 23 then 1.35   -- Friday evening exodus
    when p_dir = 'sg_to_jb' and p_dow = 6 and p_hr between 6 and 12 then 1.1     -- Saturday morning
    when p_dir = 'sg_to_jb' and p_dow = 0 and p_hr between 6 and 12 then 0.85
    when p_dir = 'jb_to_sg' and p_dow = 0 and p_hr between 14 and 23 then 1.3    -- Sunday evening return
    when p_dir = 'jb_to_sg' and p_dow = 6 and p_hr between 14 and 23 then 0.85
    when p_dir = 'jb_to_sg' and p_dow = 1 and p_hr between 4 and 8 then 1.1      -- Monday morning
    else 1 end
$$;

create or replace function public.prior_factor(p_dir text, p_dow int, p_hr int) returns real
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(
    (select s.factor * prior_day_factor(p_dir, p_dow, p_hr) from prior_shape s
     where s.direction = p_dir and s.hour = p_hr and s.day_type = case when p_dow in (0, 6) then 'weekend' else 'weekday' end),
    prior_factor_hand(p_dir, p_dow, p_hr))::real
$$;

/* prior_factor for every direction in places and all 24 hours of the given weekdays */
create or replace function public.prior_factors(p_dows int[]) returns table (direction text, dow int, hour int, factor real)
language sql stable security definer set search_path = public, pg_temp as $$
  select d.direction, w.dow, h.hour,
    coalesce(s.factor * prior_day_factor(d.direction, w.dow, h.hour), prior_factor_hand(d.direction, w.dow, h.hour))::real
  from (select distinct p.direction from places p) d
  cross join (select distinct x.dow from unnest(p_dows) x(dow)) w
  cross join generate_series(0, 23) h(hour)
  left join prior_shape s on s.direction = d.direction and s.hour = h.hour
    and s.day_type = case when w.dow in (0, 6) then 'weekend' else 'weekday' end
$$;

/* the weekday each day runs like: a public holiday like a Sunday, Monday to Thursday before one like a Friday */
create or replace function public.effective_dows(p_days date[]) returns table (d date, dow int)
language sql stable security definer set search_path = public, pg_temp as $$
  with h as (select (x->>'date')::date hd from app_config c, jsonb_array_elements(c.value->'public') x where c.key = 'holidays')
  select u.day, case
    when exists (select 1 from h where hd = u.day) then 0
    when exists (select 1 from h where hd = u.day + 1) and extract(dow from u.day) between 1 and 4 then 5
    else extract(dow from u.day)::int end
  from (select distinct x.day from unnest(p_days) x(day)) u
$$;

create or replace function public.effective_dow(d date) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select e.dow from effective_dows(array[$1]) e
$$;

/* typical_total for whole days: the recorded usual minutes, else the estimate from the option's legs */
create or replace function public.typical_totals(p_journeys text[], p_dows int[])
returns table (journey text, dow int, hour int, minutes real, estimate boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  with pf as (select * from prior_factors(p_dows)),
  g as (select distinct pf.dow, pf.hour from pf),
  l as (
    select o.headline, x.i, x.leg, p.typical_dwell_min, p.direction
    from journey_options o cross join lateral jsonb_array_elements(o.legs) with ordinality x(leg, i)
    left join places p on p.id = x.leg->>'z'
    where o.headline = any (p_journeys)),
  pr as (
    select l.headline, g.dow, g.hour, round(sum(case
        when l.leg->>'t' = 'wait' then greatest(case when g.dow between 1 and 5 and (g.hour between 6 and 9 or g.hour between 17 and 20)
                                              then (l.leg->'hw'->>'peak')::real else (l.leg->'hw'->>'off')::real end, 1) / 2
        when l.leg->>'t' in ('ciq', 'bridge') then coalesce((l.leg->>'min')::real, l.typical_dwell_min, 10)
                                              * coalesce(pf.factor, prior_factor_hand(l.direction, g.dow, g.hour))
        else coalesce((l.leg->>'min')::real, 0) end order by l.i)::numeric)::real m
    from l cross join g
    left join pf on pf.direction = l.direction and pf.dow = g.dow and pf.hour = g.hour
    group by l.headline, g.dow, g.hour)
  select pr.headline, pr.dow, pr.hour, coalesce(b.total_p50, pr.m), b.total_p50 is null
  from pr left join journey_baseline b on b.journey = pr.headline and b.dow = pr.dow and b.hour = pr.hour
$$;

/* road_parts_usual for several trips; a trip without readings has no row */
create or replace function public.road_parts_usuals(p_trips text[]) returns table (trip text, doc jsonb)
language sql stable security definer set search_path = public as $$
with r as (
  select a.trip, (a.at at time zone 'Asia/Singapore') sg, nullif(a.parts[1], 'NaN'::real) p1, nullif(a.parts[2], 'NaN'::real) p2,
         nullif(a.parts[3], 'NaN'::real) p3, nullif(a.parts[4], 'NaN'::real) p4, nullif(a.parts[5], 'NaN'::real) p5
  from admin_road_reads a where a.trip = any (p_trips) and a.at > now() - interval '15 weeks' and a.at <= now()),
d as (
  select r.trip, sg::date d, extract(hour from sg)::int hr, avg(greatest(p1, p3, p4)) s, avg(p1) p1, avg(p3) p3, avg(p4) p4, avg(p2) b1, avg(p5) b2
  from r where sg::date < sg_now()::date group by 1, 2, 3),
k as (select x.dow dw, d.* from d join effective_dows(array(select distinct d.d from d)) x on x.d = d.d),
c as (
  select k.trip, case when grouping(dw) = 1 then 7 else dw end dw, hr, count(s) n, avg(s) s, avg(p1) p1, avg(p3) p3, avg(p4) p4, avg(b1) b1, avg(b2) b2
  from k group by grouping sets ((k.trip, dw, hr), (k.trip, hr)))
select c.trip, coalesce(jsonb_agg(jsonb_build_array(dw, hr, road_level(s), n,
  case when road_level(s) = 0 then null when coalesce(p4, 0) >= greatest(coalesce(p1, 0), coalesce(p3, 0)) then 4
       when coalesce(p3, 0) >= coalesce(p1, 0) then 3 else 1 end, road_level(b1), road_level(b2)) order by dw, hr)
  filter (where n >= 3), '[]')
from c group by c.trip
$$;

-- ---------- every minute: the estimates ----------
create or replace function estimate_journeys() returns void
language plpgsql security definer set search_path = public as $$
declare
  v_peak boolean := is_peak(sg_now());
  v_dow int := extract(dow from sg_now());
  v_edow int := effective_dow(sg_now()::date);
  v_hr int := extract(hour from sg_now());
  v_tod text := to_char(sg_now(), 'HH24:MI');
begin
  with legs as (
    select o.id, o.headline, x.i, x.leg->>'t' t, x.leg->>'z' z, x.leg->>'route' route, (x.leg->>'min')::real leg_min,
      case when v_peak then (x.leg->'hw'->>'peak')::real else (x.leg->'hw'->>'off')::real end hwv
    from journey_options o cross join lateral jsonb_array_elements(o.legs) with ordinality x(leg, i)),
  next_bus as (   -- how full the next bus is, per stop code and service
    select distinct on (lta_code, service) lta_code, service, load from bus_load
    where at > now() - interval '5 minutes' order by lta_code, service, at desc, eta_min nulls last),
  volume as (     -- this hour's tap-ins against the stop's median hour (stop_volume_factor)
    select v.lta_code, least(greatest((max(v.tap_in) filter (where v.hour = v_hr))::real
      / nullif(percentile_cont(0.5) within group (order by v.tap_in) filter (where v.tap_in > 0), 0), 0.6), 2.5)::real f
    from stop_volume v join (select lta_code, max(month) as month from stop_volume group by lta_code) lm using (lta_code, month)
    where v.day_type = case when v_edow in (0, 6) then 'weekend' else 'weekday' end
    group by v.lta_code),
  roads as (select x.crossing, road_ratio(x.route) rr from (values ('causeway', 'bke_woodlands'), ('second_link', 'aye_tuas')) x(crossing, route)),
  looked as (     -- every leg with all it needs, each table joined once
    select l.*, sl.level, vo.f vf, nb.load ld, bl.dwell_p50 b_dwell, p.typical_dwell_min,
      case when l.t = 'wait' then sl.typical_wait_min < 180 when l.t in ('ciq', 'bridge') then zl.dwell_p50 < 240 end is true live,
      case when l.t = 'wait' then sl.typical_wait_min else zl.dwell_p50 end live_min,
      case when l.t = 'wait' then sl.n_samples else zl.n_exits end live_n,
      coalesce(pf.factor, prior_factor_hand(p.direction, v_edow, v_hr)) factor,
      case when p.direction = 'sg_to_jb' and p.country in ('SG', 'BORDER') and ro.rr > 1.2 then ro.rr end rr,
      case when r.peak_only and not v_peak then 'peak_only'
           when r.first_bus is not null and r.last_bus is not null and not (
             (r.first_bus <= r.last_bus and v_tod between r.first_bus and r.last_bus) or
             (r.first_bus > r.last_bus and (v_tod >= r.first_bus or v_tod <= r.last_bus)) or r.last_bus = '00:00' and v_tod >= r.first_bus)
           then 'not_running' end shut
    from legs l
    left join routes r on l.t = 'wait' and r.id = l.route
    left join stop_live sl on l.t = 'wait' and sl.stop_id = l.z
    left join stops s on l.t = 'wait' and s.id = l.z
    left join volume vo on vo.lta_code = s.lta_code
    left join next_bus nb on nb.lta_code = s.lta_code and nb.service = l.route
    left join zone_live zl on l.t in ('ciq', 'bridge') and zl.zone_id = l.z
    left join zone_baseline bl on l.t in ('ciq', 'bridge') and bl.zone_id = l.z and bl.dow = v_dow and bl.hour = v_hr
    left join places p on l.t in ('ciq', 'bridge') and p.id = l.z
    left join prior_factors(array[v_edow]) pf on pf.direction = p.direction and pf.hour = v_hr
    left join roads ro on ro.crossing = case p.crossing when 'causeway' then 'causeway' else 'second_link' end),
  base as (
    select *, case
      when live then live_min
      when t = 'wait' then (greatest(hwv, 1) / 2 * case coalesce(level, 3) when 4 then 1.6 when 5 then 2.4 else 1 end)::real
      when t in ('ciq', 'bridge') then coalesce(b_dwell, (coalesce(leg_min, typical_dwell_min, 10) * factor)::real)
      else leg_min end m0
    from looked),
  busier as (     -- a busier-than-usual stop hour means more people ahead of you; a slow road in means a longer checkpoint
    select *, case
      when live then m0
      when t = 'wait' and vf > 1.2 then (m0 * (1 + (vf - 1) * 0.5))::real
      when t in ('ciq', 'bridge') and rr is not null then (m0 * least(1 + (rr - 1) * 1.5, 3))::real
      else m0 end m1
    from base),
  leg as (        -- a full next bus means you probably wait for the one after
    select id, headline, i, t, z, live, shut, case when live then live_n else 0 end n,
      round(greatest(case
        when t = 'wait' and not live and ld = 'LSD' then (m1 + greatest(hwv, 1) * 0.8)::real
        when t = 'wait' and not live and ld = 'SDA' then (m1 + greatest(hwv, 1) * 0.2)::real
        else m1 end, 0)::numeric, 1)::real m,
      case when live then 'live'
           when t = 'wait' then case when vf > 1.2 or ld in ('LSD', 'SDA') then 'benchmark' else 'timetable' end
           when t in ('ciq', 'bridge') then case when rr is not null then 'road' when b_dwell is not null then 'history' else 'estimate' end
           else 'timetable' end src
    from busier),
  srcs as (select id, array_agg(src order by i) srcs from (select id, src, min(i) i from leg group by id, src) x group by id),
  opt as (
    select id, headline, sum(m order by i) total, sum(n)::int reports, bool_or(live and t = 'ciq') live_ciq,
      jsonb_agg(jsonb_build_object('t', t, 'z', z, 'm', m, 's', src) order by i) legs,
      (array_agg(shut order by i desc) filter (where shut is not null))[1] unavailable,
      (array_agg(jsonb_build_object('t', t, 'z', z, 'm', round(m)) order by m desc, i) filter (where t in ('ciq', 'wait')))[1] worst
    from leg group by id, headline),
  calc as (select o.*, s.srcs, o.unavailable is null and o.total between 5 and 600 ok from opt o join srcs s using (id)),
  saved as (
    insert into journey_live as jl (option_id, computed_at, total_min, legs, confidence, reports, sources, reason)
    select id, now(), case when ok then round(total::numeric) end, legs,
      case when reports >= 15 and live_ciq then 'high' when reports >= 5 or 'history' = any (srcs) or 'road' = any (srcs) then 'medium' else 'low' end,
      reports, srcs, case when unavailable is not null then jsonb_build_object('t', unavailable) else worst end
    from calc
    on conflict (option_id) do update set computed_at = excluded.computed_at, total_min = excluded.total_min, legs = excluded.legs,
      confidence = excluded.confidence, reports = excluded.reports, sources = excluded.sources, reason = excluded.reason)
  insert into journey_samples (journey, at, total_min)
  select headline, date_trunc('minute', now()), round(total::numeric, 1) from calc
  where headline is not null and ok and (live_ciq or 'history' = any (srcs) or 'road' = any (srcs))
  on conflict do nothing;
end $$;

-- the minimum of 5 people (k_for) is read once per tier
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
      percentile_cont(0.8) within group (order by extract(epoch from exited_at - entered_at) / 60) p80,
      percentile_cont(0.1) within group (order by extract(epoch from exited_at - entered_at) / 60) p10,
      percentile_cont(0.2) within group (order by extract(epoch from exited_at - entered_at) / 60) p20,
      percentile_cont(0.9) within group (order by extract(epoch from exited_at - entered_at) / 60) p90,
      count(distinct floor(extract(epoch from exited_at) / 180))::int windows   -- separate 3-minute exit windows
    from visits
    where exited_at > now() - interval '30 minutes'
      and exited_at - entered_at between interval '20 seconds' and interval '4 hours'   -- impossible values dropped
    group by zone_id),
  ks as (select x.tier, k_for(x.tier) k from (select distinct tier from zones) x),
  calc as (
    select z.id, z.tier, z.typical_dwell_min, ks.k, coalesce(a.n, 0) n_act, coalesce(d.n, 0) n_ex, d.p50, d.p80, d.p10, d.p20, d.p90, d.windows,
           b.active_p50, b.dwell_p50 b_dwell
    from zones z cross join t join ks on ks.tier = z.tier
    left join act a on a.zone_id = z.id
    left join dw d on d.zone_id = z.id
    left join zone_baseline b on b.zone_id = z.id and b.dow = t.dow and b.hour = t.hr)
  insert into zone_live as zl (zone_id, computed_at, active, dwell_p50, dwell_p80, n_exits, level, baseline_active, trend, suppressed,
                               dwell_p10, dwell_p20, dwell_p90, exit_windows)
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
    not (n_act >= k or n_ex >= k),
    case when n_ex >= k then round(p10::numeric, 1) end,
    case when n_ex >= k then round(p20::numeric, 1) end,
    case when n_ex >= k then round(p90::numeric, 1) end,
    case when n_ex >= k then windows end
  from calc
  on conflict (zone_id) do update set
    trend = case when excluded.active is null or zl.active is null then 0
                 when excluded.active - zl.active >= 2 then 1 when zl.active - excluded.active >= 2 then -1 else 0 end,
    computed_at = excluded.computed_at, active = excluded.active, dwell_p50 = excluded.dwell_p50, dwell_p80 = excluded.dwell_p80,
    n_exits = excluded.n_exits, level = excluded.level, baseline_active = excluded.baseline_active, suppressed = excluded.suppressed,
    dwell_p10 = excluded.dwell_p10, dwell_p20 = excluded.dwell_p20, dwell_p90 = excluded.dwell_p90, exit_windows = excluded.exit_windows;
$$;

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

  with ks as (select x.tier, k_for(x.tier) k from (select distinct tier from stops) x)
  insert into stop_live as sl (stop_id, computed_at, waiting, level, typical_wait_min, n_samples, last_departure_at, last_departure_route, suppressed)
  select s.id, now(), zl.active, zl.level,
    case when coalesce(w.n, 0) >= ks.k then round(w.p50::numeric, 1) end,
    coalesce(w.n, 0), d.departed_at, d.route_guess,
    coalesce(zl.suppressed, true) and coalesce(w.n, 0) < ks.k
  from stops s join ks on ks.tier = s.tier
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

-- ---------- what the Worker publishes ----------
CREATE OR REPLACE FUNCTION public.build_snapshot()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with t as (select extract(dow from sg_now())::int dow, extract(hour from sg_now())::int hr, sg_now()::date d),
  days as (select t.*, a.dow dow0, b.dow dow1 from t cross join lateral effective_dows(array[t.d, t.d + 1]) a
           join lateral effective_dows(array[t.d, t.d + 1]) b on b.d = t.d + 1 where a.d = t.d),
  heads as (select o.headline j, jl.total_min live from journey_options o
            left join journey_live jl on jl.option_id = o.id and jl.computed_at > now() - interval '10 minutes'
            where o.headline is not null),
  usual as (select * from typical_totals(array(select j from heads), array(select unnest(array[dow0, dow1]) from days))),
  fc as (
    select h.j, o, (t.hr + o) % 24 hr, a.minutes, a.estimate, n.minutes now_usual, h.live
    from heads h cross join days t cross join generate_series(0, 5) o
    join usual a on a.journey = h.j and a.dow = case when t.hr + o < 24 then t.dow0 else t.dow1 end and a.hour = (t.hr + o) % 24
    join usual n on n.journey = h.j and n.dow = t.dow0 and n.hour = t.hr),
  road_now as (select distinct on (route) route, minutes, at from road_samples where at > now() - interval '20 minutes' order by route, at desc),
  road_14d as (   -- the fallback of road_usual: this hour over the last 14 days, any weekday
    select r.route, (percentile_cont(0.5) within group (order by r.minutes))::real minutes from road_hourly r cross join t
    where r.hour > now() - interval '14 days' and extract(hour from r.hour at time zone 'Asia/Singapore') = t.hr group by r.route)
  select jsonb_build_object(
    'generated_at', now(),
    'computed_at', (select max(computed_at) from zone_live),
    'zones', (select coalesce(jsonb_object_agg(zone_id, jsonb_build_array(active, level, dwell_p50, dwell_p80, trend, dwell_p10, dwell_p20, dwell_p90, exit_windows,
                  case when dwell_p50 is not null then n_exits end)), '{}')
              from zone_live zl join places p on p.id = zl.zone_id
              where zl.active is not null or zl.level is not null or zl.dwell_p50 is not null),
    'journeys', (select coalesce(jsonb_object_agg(option_id, jsonb_build_array(total_min, left(confidence, 1), reports,
                    (select jsonb_agg(round((l->>'m')::numeric)) from jsonb_array_elements(legs) l),
                    (select string_agg(left(l->>'s', 1), '') from jsonb_array_elements(legs) l), reason)), '{}')
                 from journey_live where computed_at > now() - interval '10 minutes'),
    'best_time', (select coalesce(jsonb_object_agg(j, hours), '{}') from (
        select j, jsonb_agg(jsonb_build_array(hr,
                 round(greatest(minutes + coalesce(live - now_usual, 0) * exp(-o / 2.0), 1)::numeric),
                 case when estimate then 1 else 0 end) order by o) hours
        from fc where minutes is not null group by j) x),
    -- road: route -> [minutes now, usual for this hour (road_usual) or null, epoch_s of reading]
    'road', (select coalesce(jsonb_object_agg(s.route, jsonb_build_array(s.minutes,
                 round(coalesce(b.minutes, f.minutes)::numeric, 1), extract(epoch from s.at)::bigint)), '{}')
             from road_now s cross join days t
             left join road_baseline b on b.route = s.route and b.dow = t.dow0 and b.hour = t.hr
             left join road_14d f on f.route = s.route),
    'incidents', (select coalesce(value->'items', '[]') from app_config
                  where key = 'road_incidents' and (value->>'at')::timestamptz > now() - interval '20 minutes'),
    -- v1.6.6 flow: the road readings' factor per trip and part (road_flow), only while the switch is on
    'flow', case when (select value from app_config where key = 'road_flow') = '"on"'::jsonb then road_flow() end,
    -- v1.6.7 roads: the last 30 minutes of road levels per trip and part (road_parts), only while the switch is on
    'roads', case when (select value from app_config where key = 'road_parts') = '"on"'::jsonb then road_parts() end)
$function$;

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
               from stops s join (
                 select distinct on (lta_code, service) lta_code, service, load, eta_min from bus_load
                 where at > now() - interval '5 minutes'
                 order by lta_code, service, at desc, eta_min nulls last) b on b.lta_code = s.lta_code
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
    'volume', (select coalesce(jsonb_object_agg(id, doc), '{}') from (
                 select id, jsonb_object_agg(day_type, taps) || jsonb_build_object('month', month) doc from (
                   select s.id, m.month, k.day_type, jsonb_agg(coalesce(w.tap_in, 0) order by h) taps
                   from stops s join (select lta_code, max(month) as month from stop_volume group by lta_code) m on m.lta_code = s.lta_code
                   cross join (values ('weekday'), ('weekend')) k(day_type) cross join generate_series(0, 23) h
                   left join stop_volume w on w.lta_code = s.lta_code and w.month = m.month and w.day_type = k.day_type and w.hour = h
                   group by s.id, m.month, k.day_type) d
                 group by id, month) x),
    -- MRT station -> latest crowd level (≤ 20 min old)
    'mrt', (select coalesce(jsonb_object_agg(station, level), '{}') from (
              select distinct on (station) station, level from mrt_crowd where at > now() - interval '20 minutes'
              order by station, at desc) m))
$$;

create or replace function build_routes() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'v', (select value #>> '{}' from app_config where key = 'network_version'),
    'generated_at', now(),
    'routes', (select jsonb_agg(jsonb_build_object(
        'id', r.id, 'operator', r.operator, 'crossing', r.crossing, 'kind', r.kind, 'color', r.color,
        'hw', jsonb_build_array(r.headway_peak_min, r.headway_off_min), 'hours', jsonb_build_array(r.first_bus, r.last_bus),
        'peak_only', r.peak_only, 'verified', r.verified, 'notes', r.notes,
        'patterns', p.patterns, 'shared_queues', coalesce(q.ids, '[]'))
      order by r.kind, r.crossing, r.id)
      from routes r
      left join (select route_id, jsonb_agg(jsonb_build_object('id', id, 'dir', direction, 'variant', variant, 'rule', time_rule, 'calls', calls) order by id) patterns
                 from route_patterns group by route_id) p on p.route_id = r.id
      left join (select u.route_id, jsonb_agg(s.id order by s.id) ids from shared_queues s cross join lateral unnest(s.routes) u(route_id)
                 group by u.route_id) q on q.route_id = r.id))
$$;

-- every history file at once: journey -> the file's text. 'typical' is the small file of usual levels.
create or replace function public.build_histories(p_journeys text[]) returns table (journey text, doc text)
language sql stable security definer set search_path = public as $$
  with trips as (select distinct x.j from unnest(p_journeys) x(j) where x.j <> 'typical'),
  o as (select t.j, jo.id, jo.legs from trips t left join journey_options jo on jo.headline = t.j),
  ciqs as (select distinct o.j, l->>'z' z from o cross join lateral jsonb_array_elements(o.legs) l where l->>'t' = 'ciq'),
  total as (
    select h.journey j, jsonb_agg(jsonb_build_array(extract(epoch from h.hour)::bigint, h.total_p50) order by h.hour) a
    from journey_hourly h where h.journey in (select j from trips) and h.hour > now() - interval '7 days' group by h.journey),
  typical as (
    select tt.journey j, jsonb_agg(jsonb_build_array(tt.dow, tt.hour, round(tt.minutes::numeric), case when tt.estimate then 1 else 0 end) order by tt.dow, tt.hour) a
    from typical_totals(array(select j from trips), array[0, 1, 2, 3, 4, 5, 6]) tt where tt.minutes is not null group by tt.journey),
  ciq_past as (
    select r.zone_id z, jsonb_agg(jsonb_build_array(extract(epoch from r.hour)::bigint, r.active_avg, r.dwell_p50) order by r.hour) a
    from hourly_rollups r where r.zone_id in (select z from ciqs) and r.hour > now() - interval '7 days' group by r.zone_id),
  ciq_week as (   -- typical_ciq for all 168 hours
    select p.id z, jsonb_agg(jsonb_build_array(pf.dow, pf.hour,
        round(coalesce(b.dwell_p50, coalesce(p.typical_dwell_min, 10) * pf.factor)::real::numeric), case when b.dwell_p50 is null then 1 else 0 end) order by pf.dow, pf.hour) a
    from places p join prior_factors(array[0, 1, 2, 3, 4, 5, 6]) pf on pf.direction = p.direction
    left join zone_baseline b on b.zone_id = p.id and b.dow = pf.dow and b.hour = pf.hour
    where p.id in (select z from ciqs) group by p.id),
  ciq as (
    select c.j, jsonb_object_agg(c.z, coalesce(h.a, '[]')) past, jsonb_object_agg(c.z, w.a) week
    from ciqs c left join ciq_past h on h.z = c.z left join ciq_week w on w.z = c.z group by c.j),
  past as (
    select x.trip j, jsonb_object_agg(x.mode, x.pts) a from (
      select a.trip, a.mode, jsonb_agg(jsonb_build_array(extract(epoch from a.hour)::bigint, round(a.minutes::numeric)) order by a.hour) pts
      from answer_hourly a where a.trip in (select j from trips) and a.hour > now() - interval '22 days' group by a.trip, a.mode) x group by x.trip),
  -- usual road levels per weekday and hour, only while the switch is on
  sw as (select coalesce((select value from app_config where key = 'road_parts') = '"on"'::jsonb, false) is_on),
  roads as (select u.trip j, u.doc a from road_parts_usuals(case when (select is_on from sw) then array(select j from trips) end) u)
  select o.j, jsonb_build_object(
      'journey', o.j, 'generated_at', now(), 'option', o.id,
      'total', coalesce(total.a, '[]'), 'typical', coalesce(typical.a, '[]'),
      'ciq', coalesce(ciq.past, '{}'), 'ciq_typical', coalesce(ciq.week, '{}'), 'past', coalesce(past.a, '{}'),
      'roads', case when (select is_on from sw) and o.j in ('causeway_sg_to_jb', 'causeway_jb_to_sg', 'second_link_sg_to_jb', 'second_link_jb_to_sg')
                    then coalesce(roads.a, '[]') end)::text
  from o left join total using (j) left join typical using (j) left join ciq using (j) left join past using (j) left join roads using (j)
  union all
  select 'typical', jsonb_build_object('generated_at', now(), 'levels', (
      select coalesce(jsonb_object_agg(zone_id, lvl), '{}') from (
        select b.zone_id, level_of((b.active_p50 / nullif(avg(b2.active_p50), 0))::real) lvl
        from zone_baseline b join zone_baseline b2 on b2.zone_id = b.zone_id
        where b.dow = extract(dow from sg_now()) and b.hour = extract(hour from sg_now())
        group by b.zone_id, b.active_p50) x where lvl is not null))::text
  where 'typical' = any (p_journeys)
$$;

create or replace function build_history(p_journey text) returns jsonb
language sql stable security definer set search_path = public as $$
  select h.doc::jsonb from build_histories(array[p_journey]) h
$$;

create or replace function public.road_flow() returns jsonb
language sql stable security definer set search_path = public as $$
with latest as (
  select distinct on (trip) trip, at, parts, (at at time zone 'Asia/Singapore') sg from admin_road_reads
  where at > now() - interval '20 minutes' and at <= now() order by trip, at desc),
k as (select trip, at, parts, sg, extract(hour from sg)::int hr from latest),
daily as (
  select r.trip, (r.at at time zone 'Asia/Singapore')::date d, u.i, avg(u.s) s
  from admin_road_reads r join k on k.trip = r.trip
  cross join lateral unnest(r.parts) with ordinality u(s, i)
  where r.at > now() - interval '15 weeks' and r.at <= now() and u.i in (1, 3, 4) and u.s is not null and u.s <> 'NaN'::real
    and extract(hour from r.at at time zone 'Asia/Singapore')::int = k.hr
    and (r.at at time zone 'Asia/Singapore')::date < k.sg::date
  group by 1, 2, 3),
days as (select * from effective_dows(array(select d from daily union select sg::date from k))),
usual as (
  select d.trip, d.i,
    avg(d.s) filter (where dd.dow = kd.dow) s_dow, count(*) filter (where dd.dow = kd.dow) n_dow,
    avg(d.s) s_all, count(*) n_all
  from daily d join k on k.trip = d.trip join days dd on dd.d = d.d join days kd on kd.d = k.sg::date group by d.trip, d.i),
f as (
  select k.trip, k.at,
    case u.i when 3 then 'bridge' when 1 then case when k.trip like '%sg_to_jb' then 'sg' else 'jb' end
             else case when k.trip like '%sg_to_jb' then 'jb' else 'sg' end end part,
    case when u.n_dow >= 3 then round(least(2.5, greatest(0.6, (1 + k.parts[u.i]) / (1 + u.s_dow)))::numeric, 1)
         when u.n_all >= 3 then round(least(2.5, greatest(0.6, (1 + k.parts[u.i]) / (1 + u.s_all)))::numeric, 1) end factor
  from k join usual u on u.trip = k.trip
  where k.parts[u.i] is not null and k.parts[u.i] <> 'NaN'::real)
select case when count(*) = 0 then null else jsonb_build_object(
  'at', to_char(min(at) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  'trips', (select jsonb_object_agg(trip, o) from (select trip, jsonb_object_agg(part, factor) o from f where factor is not null group by trip) x)) end
from f where factor is not null

$$;

-- ---------- what the Worker sends in ----------
create or replace function public.ingest_road(p jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
begin
  insert into road_samples (route, at, minutes)
  select r.k, date_trunc('minute', now()), (r.v::text)::real from jsonb_each(coalesce(p->'routes', '{}')) r(k, v)
  where r.k in ('bke_woodlands', 'aye_tuas', 'cw_bus_sg_jb', 'cw_bus_jb_sg')
    and case when jsonb_typeof(r.v) = 'number' then (r.v::text)::real between 1 and 300 else false end
  on conflict (route, at) do update set minutes = excluded.minutes;
  if p ? 'incidents' then
    insert into app_config (key, value)
    values ('road_incidents', jsonb_build_object('at', now(), 'items', coalesce(p->'incidents', '[]')))
    on conflict (key) do update set value = excluded.value;
  end if;
end $function$;

create or replace function ingest_crowd(p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare t timestamptz := date_trunc('minute', now());
begin
  insert into bus_load (lta_code, service, at, load, eta_min)
  select e->>'code', left(e->>'service', 8), t, e->>'load', (e->>'eta')::real
  from jsonb_array_elements(coalesce(p->'bus', '[]')) e
  where e->>'load' in ('SEA', 'SDA', 'LSD') and e->>'code' ~ '^[0-9]{5}$'
  on conflict do nothing;
  insert into bus_next (lta_code, service, at, buses)
  select n.e->>'code', n.e->>'service', now(), (
        select coalesce(jsonb_agg(jsonb_build_array(
                 (b->>0)::bigint, b->>1, case when (b->>2)::int = 1 then 1 else 0 end,
                 -- position only for GPS-tracked buses inside Singapore + southern Johor
                 case when (b->>2)::int = 1 and jsonb_typeof(b->3) = 'number' and (b->>3)::numeric between 1.15 and 1.6
                           and (b->>4)::numeric between 103.5 and 104.1 then round((b->>3)::numeric, 5) end,
                 case when (b->>2)::int = 1 and jsonb_typeof(b->3) = 'number' and (b->>3)::numeric between 1.15 and 1.6
                           and (b->>4)::numeric between 103.5 and 104.1 then round((b->>4)::numeric, 5) end,
                 case (b->>5) when '1' then 1 when '0' then 0 end)
               order by (b->>0)::bigint), '[]')
        from (select b from jsonb_array_elements(n.e->'buses') b limit 3) x
        where jsonb_typeof(b->0) = 'number' and b->>1 in ('SEA', 'SDA', 'LSD'))
  from (   -- one row per stop and service, the last one sent: an upsert may not touch a row twice
    select distinct on (e->>'code', e->>'service') e from jsonb_array_elements(coalesce(p->'next', '[]')) with ordinality x(e, i)
    where e->>'code' ~ '^[0-9]{5}$' and e->>'service' ~ '^[0-9A-Z]{1,6}$' and jsonb_typeof(e->'buses') = 'array'
    order by e->>'code', e->>'service', i desc) n
  on conflict (lta_code, service) do update set at = excluded.at, buses = excluded.buses;
  insert into mrt_crowd (station, at, level)
  select e->>'station', t, e->>'level' from jsonb_array_elements(coalesce(p->'mrt', '[]')) e
  where e->>'level' in ('l', 'm', 'h') and e->>'station' ~ '^[A-Z]{2}[0-9]{1,2}$'
  on conflict do nothing;
  if p ? 'mrt_forecast' then
    insert into app_config (key, value) values ('mrt_forecast', jsonb_build_object('at', now(), 'v', p->'mrt_forecast'))
    on conflict (key) do update set value = excluded.value;
  end if;
  if jsonb_typeof(p->'jb'->'kmh') = 'number' and (p->'jb'->>'n')::int >= 3 then
    insert into road_samples (route, at, minutes) values ('jb_ciq_bus_kmh', t, greatest((p->'jb'->>'kmh')::real, 1))
    on conflict (route, at) do update set minutes = excluded.minutes;
  end if;
end $$;

-- the public door: same checks and answers as before, with the two lookups done once for the whole batch
create or replace function ingest_visits(session_token text, batch jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  h text;
  s sessions%rowtype;
  e jsonb;
  ok int := 0;
  skipped int := 0;
  v_id uuid; v_anon uuid; v_zone text; v_op text; v_at timestamptz; v_spd text; v_acc smallint;
  retired uuid[]; known text[];
  allowed constant text[] := array['id', 'anon', 'zone', 'op', 'at', 'spd', 'acc'];
begin
  if session_token is null or length(session_token) not between 32 and 128 then
    raise exception 'invalid session' using errcode = '28000';
  end if;
  h := encode(sha256(convert_to(session_token, 'UTF8')), 'hex');
  select * into s from sessions where token_hash = h for update;
  if not found or s.expires_at < now() then
    raise exception 'invalid session' using errcode = '28000';
  end if;

  if s.window_start < now() - interval '10 minutes' then
    update sessions set window_start = now(), window_calls = 1 where token_hash = h;
  elsif s.window_calls >= 30 then
    return jsonb_build_object('ok', false, 'error', 'rate_limited', 'retry_after_s',
      ceil(extract(epoch from s.window_start + interval '10 minutes' - now())));
  else
    update sessions set window_calls = window_calls + 1 where token_hash = h;
  end if;

  if jsonb_typeof(batch) <> 'array' or jsonb_array_length(batch) = 0 or jsonb_array_length(batch) > 50 then
    return jsonb_build_object('ok', false, 'error', 'bad_batch_size');
  end if;
  if exists (
    select 1 from jsonb_array_elements(batch) x
    where jsonb_typeof(x) <> 'object'
       or exists (select 1 from jsonb_object_keys(x) k where k <> all (allowed))
  ) then
    return jsonb_build_object('ok', false, 'error', 'unexpected_fields');
  end if;

  select array(select r.anon_id from retired_ids r where r.anon_id in (
    select case when pg_input_is_valid(x->>'anon', 'uuid') then (x->>'anon')::uuid end from jsonb_array_elements(batch) x)) into retired;
  select array(select id from places where id in (select x->>'zone' from jsonb_array_elements(batch) x)
               union all select id from stops where id in (select x->>'zone' from jsonb_array_elements(batch) x)) into known;

  for e in select * from jsonb_array_elements(batch) loop
    begin
      v_id := (e->>'id')::uuid;
      v_anon := (e->>'anon')::uuid;
      v_zone := e->>'zone';
      v_op := e->>'op';
      v_at := to_timestamp((e->>'at')::double precision / 1000);
      v_spd := coalesce(e->>'spd', 'unknown');
      v_acc := (e->>'acc')::smallint;
    exception when others then
      skipped := skipped + 1; continue;
    end;
    if v_id is null or v_anon is null or v_op is null or v_at is null or v_zone is null or v_op not in ('enter', 'seen', 'exit')
       or v_at < now() - interval '6 hours' or v_at > now() + interval '2 minutes'
       or v_spd not in ('walking', 'vehicle', 'unknown')
       or (v_acc is not null and v_acc not between 0 and 3)
       or v_anon = any (retired) or v_zone <> all (known) then
      skipped := skipped + 1; continue;
    end if;

    if v_op = 'enter' then
      insert into visits (id, anon_id, zone_id, entered_at, last_seen_at, accuracy_bucket)
      values (v_id, v_anon, v_zone, v_at, v_at, v_acc)
      on conflict (id) do nothing;
    elsif v_op = 'seen' then
      update visits set last_seen_at = greatest(last_seen_at, v_at), accuracy_bucket = coalesce(v_acc, accuracy_bucket)
      where id = v_id and anon_id = v_anon and zone_id = v_zone and exited_at is null;
    else
      update visits set exited_at = greatest(v_at, entered_at), last_seen_at = greatest(last_seen_at, v_at), exit_speed_bucket = v_spd
      where id = v_id and anon_id = v_anon and zone_id = v_zone and exited_at is null
        and v_at - entered_at < interval '6 hours';
    end if;
    ok := ok + 1;
  end loop;
  return jsonb_build_object('ok', true, 'accepted', ok, 'skipped', skipped);
end $$;

create or replace function public.ingest_cam_counts(p jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare r jsonb;
begin
  begin
    insert into cam_counts (cam, at, total, v, jb, sg)
    select e->>'cam', (e->>'at')::timestamptz, least(greatest((e->>'total')::int, 0), 500),
           array(select least(greatest(x::int, 0), 1000)::smallint from jsonb_array_elements_text(e->'v') with ordinality t(x, n) order by n),
           case when jsonb_typeof(e->'jb') = 'number' then least(greatest(round((e->>'jb')::numeric), 0), 500)::smallint end,
           case when jsonb_typeof(e->'sg') = 'number' then least(greatest(round((e->>'sg')::numeric), 0), 500)::smallint end
    from jsonb_array_elements(coalesce(p, '[]')) q(e)
    where (e->>'cam') ~ '^[0-9]{4}$' and jsonb_typeof(e->'total') = 'number'
      and jsonb_typeof(e->'at') = 'string' and (e->>'at') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
      and case when jsonb_typeof(e->'v') = 'array' then jsonb_array_length(e->'v') <= 900 and jsonb_array_length(e->'v') % 3 = 0 else false end
    on conflict (cam, at) do nothing;
  exception when others then   -- a bad row (or, for an upsert, the same row twice): one at a time, as before
    raise warning 'ingest_cam_counts: batch insert failed (%), row by row', sqlerrm;
    for r in select * from jsonb_array_elements(coalesce(p, '[]')) loop
      if (r->>'cam') ~ '^[0-9]{4}$'
         and jsonb_typeof(r->'total') = 'number'
         and jsonb_typeof(r->'at') = 'string' and (r->>'at') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
         and jsonb_typeof(r->'v') = 'array' and jsonb_array_length(r->'v') <= 900 and jsonb_array_length(r->'v') % 3 = 0 then
        begin -- one bad row is skipped, not the whole minute
          insert into cam_counts (cam, at, total, v, jb, sg)
          values (r->>'cam', (r->>'at')::timestamptz, least(greatest((r->>'total')::int, 0), 500),
                  array(select least(greatest(x::int, 0), 1000)::smallint from jsonb_array_elements_text(r->'v') with ordinality t(x, n) order by n),
                  case when jsonb_typeof(r->'jb') = 'number' then least(greatest(round((r->>'jb')::numeric), 0), 500)::smallint end,
                  case when jsonb_typeof(r->'sg') = 'number' then least(greatest(round((r->>'sg')::numeric), 0), 500)::smallint end)
          on conflict (cam, at) do nothing;
        exception when invalid_datetime_format or datetime_field_overflow or invalid_text_representation or numeric_value_out_of_range then
          null;
        end;
      end if;
    end loop;
  end;
  delete from cam_counts where at < now() - interval '8 weeks';
end $function$;

create or replace function public.log_jam_checks(p jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare r jsonb;
begin
  begin
    insert into jam_checks (at, trip, side, lta_raw, lta, age_min, crawl, slow_km, road_min, cam_ratio, cam_min, bikes)
    select (e->>'at')::timestamptz, e->>'trip', e->>'side', (e->>'lta_raw')::smallint, (e->>'lta')::smallint,
            (e->>'age_min')::smallint, (e->>'crawl')::real, (e->>'slow_km')::real, (e->>'road_min')::real, (e->>'cam_ratio')::real,
            (e->>'cam_min')::smallint, (e->>'bikes')::smallint
    from jsonb_array_elements(coalesce(p, '[]')) q(e)
    on conflict (trip, side, at) do nothing;
  exception when others then   -- a bad row (or, for an upsert, the same row twice): one at a time, as before
    raise warning 'log_jam_checks: batch insert failed (%), row by row', sqlerrm;
    for r in select * from jsonb_array_elements(coalesce(p, '[]')) loop
      begin -- one bad row is skipped, not the whole run
        insert into jam_checks (at, trip, side, lta_raw, lta, age_min, crawl, slow_km, road_min, cam_ratio, cam_min, bikes)
        values ((r->>'at')::timestamptz, r->>'trip', r->>'side', (r->>'lta_raw')::smallint, (r->>'lta')::smallint,
                (r->>'age_min')::smallint, (r->>'crawl')::real, (r->>'slow_km')::real, (r->>'road_min')::real, (r->>'cam_ratio')::real,
                (r->>'cam_min')::smallint, (r->>'bikes')::smallint)
        on conflict (trip, side, at) do nothing;
      exception when invalid_datetime_format or datetime_field_overflow or invalid_text_representation
                or numeric_value_out_of_range or check_violation or not_null_violation then
        raise warning 'jam_checks row skipped (%): %', sqlerrm, r;
      end;
    end loop;
  end;
  delete from jam_checks where at < now() - interval '30 days';
end $function$;

create or replace function public.log_answers(p jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare r jsonb;
begin
  begin
    insert into answer_hourly (trip, mode, hour, minutes)
    select e->>'trip', e->>'mode', (e->>'hour')::timestamptz, (e->>'minutes')::real
    from jsonb_array_elements(coalesce(p, '[]')) q(e)
    on conflict (trip, mode, hour) do update set minutes = excluded.minutes;
  exception when others then   -- a bad row (or, for an upsert, the same row twice): one at a time, as before
    raise warning 'log_answers: batch insert failed (%), row by row', sqlerrm;
    for r in select * from jsonb_array_elements(coalesce(p, '[]')) loop
      begin -- one bad row is skipped, not the whole run
        insert into answer_hourly (trip, mode, hour, minutes)
        values (r->>'trip', r->>'mode', (r->>'hour')::timestamptz, (r->>'minutes')::real)
        on conflict (trip, mode, hour) do update set minutes = excluded.minutes;
      exception when invalid_datetime_format or datetime_field_overflow or invalid_text_representation
                or numeric_value_out_of_range or check_violation or not_null_violation then
        raise warning 'answer_hourly row skipped (%): %', sqlerrm, r;
      end;
    end loop;
  end;
  delete from answer_hourly where hour < now() - interval '60 days';
end $function$;

create or replace function public.log_answer_trial(p jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare r jsonb;
begin
  begin
    insert into answer_trial (trip, mode, hour, without, with_flow)
    select e->>'trip', e->>'mode', (e->>'hour')::timestamptz, (e->>'without')::real, (e->>'with_flow')::real
    from jsonb_array_elements(coalesce(p, '[]')) q(e)
    on conflict (trip, mode, hour) do update set without = excluded.without, with_flow = excluded.with_flow;
  exception when others then   -- a bad row (or, for an upsert, the same row twice): one at a time, as before
    raise warning 'log_answer_trial: batch insert failed (%), row by row', sqlerrm;
    for r in select * from jsonb_array_elements(coalesce(p, '[]')) loop
      begin -- one bad row is skipped, not the whole run
        insert into answer_trial (trip, mode, hour, without, with_flow)
        values (r->>'trip', r->>'mode', (r->>'hour')::timestamptz, (r->>'without')::real, (r->>'with_flow')::real)
        on conflict (trip, mode, hour) do update set without = excluded.without, with_flow = excluded.with_flow;
      exception when invalid_datetime_format or datetime_field_overflow or invalid_text_representation
                or numeric_value_out_of_range or check_violation or not_null_violation then
        raise warning 'answer_trial row skipped (%): %', sqlerrm, r;
      end;
    end loop;
  end;
  delete from answer_trial where hour < now() - interval '60 days';
end $function$;

-- ---------- who may call the new ones: the Worker and the cron jobs only, as for the rest ----------
revoke all on function prior_day_factor(text, int, int), prior_factors(int[]), effective_dows(date[]), typical_totals(text[], int[]),
  road_parts_usuals(text[]), build_histories(text[]) from public, anon, authenticated;
grant execute on function prior_day_factor(text, int, int), prior_factors(int[]), effective_dows(date[]), typical_totals(text[], int[]),
  road_parts_usuals(text[]), build_histories(text[]) to service_role;
