-- 1. LTA DataMall road data: expressway time towards each SG checkpoint (EstTravelTimes) + incidents nearby.
-- 2. A labelled "typical-week estimate" for every hour we have not measured yet (cold start).
-- 3. Near-term forecast: the next hours lean on what is happening now and fade back to the usual pattern.

-- ---------- road data ----------
create table road_samples (                  -- every 5 min, kept 48 h
  route text not null,                       -- bke_woodlands | aye_tuas
  at timestamptz not null,
  minutes real not null,
  primary key (route, at)
);
create table road_hourly (                   -- kept 2 years
  route text not null,
  hour timestamptz not null,
  minutes real not null,
  primary key (route, hour)
);
create table road_baseline (
  route text not null,
  dow smallint not null,
  hour smallint not null,
  minutes real not null,
  primary key (route, dow, hour)
);
alter table road_samples enable row level security;
alter table road_hourly enable row level security;
alter table road_baseline enable row level security;
revoke all on table road_samples, road_hourly, road_baseline from anon, authenticated;

-- Worker (service role) only. p = {"routes": {"bke_woodlands": 14.0, "aye_tuas": 21.0},
--                                   "incidents": [{"crossing": "causeway", "type": "Accident", "message": "..."}]}
create or replace function ingest_road(p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare k text; v jsonb;
begin
  for k, v in select * from jsonb_each(coalesce(p->'routes', '{}')) loop
    if k in ('bke_woodlands', 'aye_tuas') and jsonb_typeof(v) = 'number' and (v::text)::real between 1 and 300 then
      insert into road_samples (route, at, minutes) values (k, date_trunc('minute', now()), (v::text)::real)
      on conflict (route, at) do update set minutes = excluded.minutes;
    end if;
  end loop;
  insert into app_config (key, value)
  values ('road_incidents', jsonb_build_object('at', now(), 'items', coalesce(p->'incidents', '[]')))
  on conflict (key) do update set value = excluded.value;
end $$;
revoke all on function ingest_road(jsonb) from public, anon, authenticated;
grant execute on function ingest_road(jsonb) to service_role;

-- latest road reading (≤ 15 min old) as a ratio to its usual for this weekday+hour, or to the quickest seen
create or replace function road_ratio(p_route text) returns real
language sql stable security definer set search_path = public, pg_temp as $$
  with cur as (select minutes from road_samples where route = p_route and at > now() - interval '15 minutes' order by at desc limit 1),
  ref as (select coalesce(
            (select minutes from road_baseline where route = p_route and dow = extract(dow from sg_now()) and hour = extract(hour from sg_now())),
            (select min(minutes) from road_samples where route = p_route)) m)
  select (cur.minutes / nullif(ref.m, 0))::real from cur, ref
$$;

-- ---------- typical-week estimate (cold start) ----------
-- How much busier than a quiet hour a checkpoint usually is, by direction, weekday (0 = Sun) and hour.
-- Built from widely reported patterns, not measurements: weekday 5–8 am rush into Singapore, Friday evening
-- and Saturday morning out of Singapore, Sunday evening back into Singapore. Public holidays behave like a
-- Sunday, and the day before one like a Friday. Replaced hour by hour by our own measurements.
create or replace function prior_factor(p_dir text, p_dow int, p_hr int) returns real
language sql immutable as $$
  select (case
    when p_hr between 0 and 3 then 0.7
    when p_dir = 'jb_to_sg' then case
      when p_dow between 1 and 5 and p_hr between 4 and 9 then
        (array[1.4, 2.2, 3.0, 2.6, 1.7, 1.2])[p_hr - 3] + case when p_dow = 1 and p_hr between 5 and 7 then 0.3 else 0 end
      when p_dow = 0 and p_hr between 14 and 23 then (array[1.2, 1.4, 1.8, 2.3, 2.8, 3.0, 2.8, 2.3, 1.7, 1.3])[p_hr - 13]
      when p_dow = 6 and p_hr between 20 and 23 then 1.3
      when p_dow between 1 and 5 and p_hr between 18 and 20 then 1.2
      else 1.0 end
    else case                                 -- sg_to_jb
      when p_dow = 5 and p_hr between 15 and 23 then (array[1.3, 1.8, 2.4, 3.0, 3.0, 2.6, 2.0, 1.5, 1.2])[p_hr - 14]
      when p_dow between 1 and 4 and p_hr between 17 and 21 then (array[1.6, 2.2, 2.2, 1.7, 1.3])[p_hr - 16]
      when p_dow = 6 and p_hr between 6 and 12 then (array[1.2, 1.6, 2.2, 2.4, 2.2, 1.8, 1.4])[p_hr - 5]
      when p_dow = 0 and p_hr between 8 and 11 then 1.4
      else 1.0 end
  end)::real
$$;

-- weekday to use for a date: holidays (SG or Johor) behave like Sunday, the day before one like Friday
create or replace function effective_dow(d date) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  with h as (select (x->>'date')::date hd from app_config, jsonb_array_elements(value->'public') x where key = 'holidays')
  select case
    when exists (select 1 from h where hd = d) then 0
    when exists (select 1 from h where hd = d + 1) and extract(dow from d) between 1 and 4 then 5
    else extract(dow from d)::int end
$$;

-- one option's estimated door-to-door minutes for a weekday+hour, from its legs and the factor above
create or replace function prior_option_total(p_option text, p_dow int, p_hr int) returns real
language sql stable security definer set search_path = public, pg_temp as $$
  select round(sum(case
      when l->>'t' = 'wait' then greatest(case when p_dow between 1 and 5 and (p_hr between 6 and 9 or p_hr between 17 and 20)
                                            then (l->'hw'->>'peak')::real else (l->'hw'->>'off')::real end, 1) / 2
      when l->>'t' in ('ciq', 'bridge') then coalesce((l->>'min')::real, p.typical_dwell_min, 10) * prior_factor(p.direction, p_dow, p_hr)
      else coalesce((l->>'min')::real, 0) end)::numeric)::real
  from journey_options o cross join jsonb_array_elements(o.legs) l left join places p on p.id = l->>'z'
  where o.id = p_option
$$;

-- measured usual time where we have it, the estimate elsewhere: (journey, dow, hour) -> minutes, is_estimate
create or replace function typical_total(p_journey text, p_dow int, p_hr int, out minutes real, out estimate boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(b.total_p50, prior_option_total(o.id, p_dow, p_hr)), b.total_p50 is null
  from journey_options o left join journey_baseline b on b.journey = o.headline and b.dow = p_dow and b.hour = p_hr
  where o.headline = p_journey
$$;

-- ---------- estimate_journeys: estimate + road signal replace the flat default ----------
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
  hwv real; zl record; b_dwell real; typ real; pl record; rr real;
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
          -- leaving Singapore: a jammed BKE/AYE towards the checkpoint means the queue is backing up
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

    -- only measured (live / history / road-adjusted) totals become history, never the bare estimate
    if o.headline is not null and unavailable is null and total between 5 and 600
       and (live_ciq or 'history' = any (srcs) or 'road' = any (srcs)) then
      insert into journey_samples (journey, at, total_min) values (o.headline, date_trunc('minute', now()), round(total::numeric, 1))
      on conflict do nothing;
    end if;
  end loop;
end $$;

-- ---------- rollups / baselines / retention now include road data ----------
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

  insert into road_hourly (route, hour, minutes)
  select route, h, round((percentile_cont(0.5) within group (order by minutes))::numeric, 1)
  from road_samples where at >= h and at < h + interval '1 hour'
  group by route
  on conflict (route, hour) do update set minutes = excluded.minutes;
$$;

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
  delete from road_baseline where true;
  insert into road_baseline (route, dow, hour, minutes)
  select route, extract(dow from hour at time zone 'Asia/Singapore'), extract(hour from hour at time zone 'Asia/Singapore'),
    percentile_cont(0.5) within group (order by minutes)
  from road_hourly where hour > now() - interval '8 weeks'
  group by 1, 2, 3;
$$;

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
$$;

-- ---------- published JSON ----------
-- best_time: the usual (or estimated) minutes for the next 6 hours, pulled towards what is happening
-- now: forecast = usual + (now - usual now) * e^(-hours ahead / 2). Index 2 = 1 when it rests on the estimate.
create or replace function build_snapshot() returns jsonb
language sql stable security definer set search_path = public as $$
  with t as (select extract(dow from sg_now())::int dow, extract(hour from sg_now())::int hr, sg_now()::date d),
  heads as (select o.headline j, jl.total_min live from journey_options o
            left join journey_live jl on jl.option_id = o.id and jl.computed_at > now() - interval '10 minutes'
            where o.headline is not null),
  fc as (
    select h.j, o,
      ((t.hr + o) % 24) hr,
      (typical_total(h.j, effective_dow(t.d + ((t.hr + o) / 24)), (t.hr + o) % 24)).*,
      (typical_total(h.j, effective_dow(t.d), t.hr)).minutes now_usual, h.live
    from heads h cross join t cross join generate_series(0, 5) o)
  select jsonb_build_object(
    'generated_at', now(),
    'computed_at', (select max(computed_at) from zone_live),
    'zones', (select coalesce(jsonb_object_agg(zone_id, jsonb_build_array(active, level, dwell_p50, dwell_p80, trend)), '{}')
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
    -- road: route -> [minutes now, usual for this hour or null, epoch_s of reading]
    'road', (select coalesce(jsonb_object_agg(s.route, jsonb_build_array(s.minutes,
                 (select round(minutes::numeric) from road_baseline b, t where b.route = s.route and b.dow = t.dow and b.hour = t.hr),
                 extract(epoch from s.at)::bigint)), '{}')
             from (select distinct on (route) route, minutes, at from road_samples
                   where at > now() - interval '20 minutes' order by route, at desc) s),
    'incidents', (select coalesce(value->'items', '[]') from app_config
                  where key = 'road_incidents' and (value->>'at')::timestamptz > now() - interval '20 minutes'))
$$;

-- history: typical now has all 168 cells; [dow, hour, minutes, 1 if estimate else 0]
create or replace function build_history(p_journey text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when p_journey = 'typical' then
    jsonb_build_object('generated_at', now(), 'levels', (
      select coalesce(jsonb_object_agg(zone_id, lvl), '{}') from (
        select b.zone_id, level_of((b.active_p50 / nullif(avg(b2.active_p50), 0))::real) lvl
        from zone_baseline b join zone_baseline b2 on b2.zone_id = b.zone_id
        where b.dow = extract(dow from sg_now()) and b.hour = extract(hour from sg_now())
        group by b.zone_id, b.active_p50) x where lvl is not null))
  else (
    with o as (select * from journey_options where headline = p_journey),
    ciqs as (select l->>'z' z from o, jsonb_array_elements(o.legs) l where l->>'t' = 'ciq')
    select jsonb_build_object(
      'journey', p_journey, 'generated_at', now(),
      'option', (select id from o),
      'total', (select coalesce(jsonb_agg(jsonb_build_array(extract(epoch from hour)::bigint, total_p50) order by hour), '[]')
                from journey_hourly where journey = p_journey and hour > now() - interval '7 days'),
      'typical', (select coalesce(jsonb_agg(jsonb_build_array(d, h, round(tt.minutes::numeric), case when tt.estimate then 1 else 0 end) order by d, h), '[]')
                  from generate_series(0, 6) d cross join generate_series(0, 23) h
                  cross join lateral typical_total(p_journey, d, h) tt where tt.minutes is not null),
      'ciq', (select coalesce(jsonb_object_agg(z, (
                 select coalesce(jsonb_agg(jsonb_build_array(extract(epoch from hour)::bigint, active_avg, dwell_p50) order by hour), '[]')
                 from hourly_rollups where zone_id = z and hour > now() - interval '7 days')), '{}') from ciqs))
  ) end
$$;

do $$
declare f text;
begin
  foreach f in array array['build_snapshot()', 'build_history(text)', 'road_ratio(text)', 'effective_dow(date)',
                           'prior_option_total(text, int, int)', 'typical_total(text, int, int)', 'prior_factor(text, int, int)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
