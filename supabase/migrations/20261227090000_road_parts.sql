-- v1.6.7: the dashboard's road readings shown part by part (spec: docs/superpowers/specs/2026-12-25-road-strip-design.md).
--  * road_level(x): the dashboard's cuts on the 0-3 part score: < 0.4 clear (0), < 1.2 slowing (1), < 2.1 slow (2), else
--    jammed (3); null or NaN -> null.
--  * road_parts(): per trip, its reads from the last 30 minutes, newest first, as [minutes before the newest read, five
--    levels]. A trip whose newest read is older than 20 minutes is left out; null when none is left. It reads only the
--    last 30 minutes (the at index), so it costs almost nothing each minute.
--  * road_parts_usual(p_trip): hourly, for history/<trip>.json: [dow, hour, level, days, slowest, booth1, booth2] for
--    each effective weekday (a holiday reads Sunday; 7 = all days) and Singapore hour with 3+ earlier dates in the last
--    15 weeks. Today is left out. Each date and hour is averaged first, so every day weighs the same. level: of the
--    slowest road part (1, 3, 4), as the dashboard; slowest: 4 if part 4 >= parts 1 and 3, else 3 if >= part 1, else 1,
--    null when clear; booth1/2: parts 2 and 5.
--  * build_snapshot: as in 20261226090000_road_flow.sql, plus 'roads' while app_config road_parts = "on".
--  * build_history: as in 20261224120500_answer_hourly.sql, plus 'roads' for the four trips while the switch is on.
--    No row is added here: the switch starts off.

create or replace function public.road_level(x double precision) returns int
language sql immutable set search_path = public as $$
  select case when x is null or x = 'NaN'::double precision then null when x < 0.4 then 0 when x < 1.2 then 1 when x < 2.1 then 2 else 3 end
$$;
revoke all on function public.road_level(double precision) from public, anon, authenticated;
grant execute on function public.road_level(double precision) to service_role;

create or replace function public.road_parts() returns jsonb
language sql stable security definer set search_path = public as $$
with recent as (
  select trip, at, parts, max(at) over (partition by trip) newest from admin_road_reads
  where at > now() - interval '30 minutes' and at <= now()),
cur as (select * from recent where newest > now() - interval '20 minutes'),
lv as (
  select trip, newest, at,
    jsonb_build_array(round(extract(epoch from newest - at) / 60)::int)
    || (select jsonb_agg(road_level(parts[i]) order by i) from generate_series(1, 5) i) rw
  from cur)
select case when count(*) = 0 then null else jsonb_build_object('trips', (
  select jsonb_object_agg(trip, jsonb_build_object('at', to_char(newest at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'r', rws))
  from (select trip, newest, jsonb_agg(rw order by at desc) rws from lv group by trip, newest) t)) end
from lv
$$;
revoke all on function public.road_parts() from public, anon, authenticated;
grant execute on function public.road_parts() to service_role;

create or replace function public.road_parts_usual(p_trip text) returns jsonb
language sql stable security definer set search_path = public as $$
with r as (
  select (at at time zone 'Asia/Singapore') sg, nullif(parts[1], 'NaN'::real) p1, nullif(parts[2], 'NaN'::real) p2,
         nullif(parts[3], 'NaN'::real) p3, nullif(parts[4], 'NaN'::real) p4, nullif(parts[5], 'NaN'::real) p5
  from admin_road_reads where trip = p_trip and at > now() - interval '15 weeks' and at <= now()),
d as (
  select sg::date d, extract(hour from sg)::int hr, avg(greatest(p1, p3, p4)) s, avg(p1) p1, avg(p3) p3, avg(p4) p4, avg(p2) b1, avg(p5) b2
  from r where sg::date < sg_now()::date group by 1, 2),
k as (select x.dw, d.* from d join (select dd, effective_dow(dd) dw from (select distinct d dd from d) z) x on x.dd = d.d),
c as (
  select case when grouping(dw) = 1 then 7 else dw end dw, hr, count(s) n, avg(s) s, avg(p1) p1, avg(p3) p3, avg(p4) p4, avg(b1) b1, avg(b2) b2
  from k group by grouping sets ((dw, hr), (hr)))
select coalesce(jsonb_agg(jsonb_build_array(dw, hr, road_level(s), n,
  case when road_level(s) = 0 then null when coalesce(p4, 0) >= greatest(coalesce(p1, 0), coalesce(p3, 0)) then 4
       when coalesce(p3, 0) >= coalesce(p1, 0) then 3 else 1 end, road_level(b1), road_level(b2)) order by dw, hr)
  filter (where n >= 3), '[]')
from c
$$;
revoke all on function public.road_parts_usual(text) from public, anon, authenticated;
grant execute on function public.road_parts_usual(text) to service_role;

CREATE OR REPLACE FUNCTION public.build_snapshot()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
                 (select round(road_usual(s.route, effective_dow(t.d), t.hr)::numeric, 1) from t),
                 extract(epoch from s.at)::bigint)), '{}')
             from (select distinct on (route) route, minutes, at from road_samples
                   where at > now() - interval '20 minutes' order by route, at desc) s),
    'incidents', (select coalesce(value->'items', '[]') from app_config
                  where key = 'road_incidents' and (value->>'at')::timestamptz > now() - interval '20 minutes'),
    -- v1.6.6 flow: the road readings' factor per trip and part (road_flow), only while the switch is on
    'flow', case when (select value from app_config where key = 'road_flow') = '"on"'::jsonb then road_flow() end,
    -- v1.6.7 roads: the last 30 minutes of road levels per trip and part (road_parts), only while the switch is on
    'roads', case when (select value from app_config where key = 'road_parts') = '"on"'::jsonb then road_parts() end)
$function$;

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
                 from hourly_rollups where zone_id = z and hour > now() - interval '7 days')), '{}') from ciqs),
      'ciq_typical', (select coalesce(jsonb_object_agg(z, (
                 select jsonb_agg(jsonb_build_array(d, h, round(tc.minutes::numeric), case when tc.estimate then 1 else 0 end) order by d, h)
                 from generate_series(0, 6) d cross join generate_series(0, 23) h
                 cross join lateral typical_ciq(z, d, h) tc where tc.minutes is not null)), '{}') from ciqs),
      'past', (select coalesce(jsonb_object_agg(mode, pts), '{}') from (
                 select mode, jsonb_agg(jsonb_build_array(extract(epoch from hour)::bigint, round(minutes::numeric)) order by hour) pts
                 from answer_hourly where trip = p_journey and hour > now() - interval '22 days' group by mode) x),
      -- v1.6.7 roads: usual road levels per weekday and hour (road_parts_usual), only while the switch is on
      'roads', case when (select value from app_config where key = 'road_parts') = '"on"'::jsonb
                     and p_journey in ('causeway_sg_to_jb', 'causeway_jb_to_sg', 'second_link_sg_to_jb', 'second_link_jb_to_sg')
                then road_parts_usual(p_journey) end))
  ) end
$$;

revoke all on function public.build_snapshot() from public, anon, authenticated;
grant execute on function public.build_snapshot() to service_role;
revoke all on function build_history(text) from public, anon, authenticated;
grant execute on function build_history(text) to service_role;
