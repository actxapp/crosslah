-- Guide pages (v2.1.0): one small file an hour with the latest estimate and the usual minutes for each hour of the day.
-- From answer_hourly only: our own estimates on LTA-side data, no TomTom and nothing from another site's maps. Nothing new is stored.
-- The Worker copies it to guides.json in the private bucket and draws the pages from it (apps/web/src/guides/figures.ts has the shape).
--  * usual: the middle value over the last 42 whole days, per road, direction, way, kind of day and hour; an hour with fewer than
--    2 days of its kind is null. Working days are day_kinds 0 and 1, weekends and holidays 2 and 3; skip_days are left out.
--  * now: the latest hour kept. at: when the Worker worked it out, 41 minutes past that hour (LOG_AT.answers).
create function public.build_guides() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
with a as (
  select trip, mode, minutes, hour, (hour at time zone 'Asia/Singapore') sg
  from answer_hourly
  where mode <> 'bus_door' and hour >= (sg_now()::date - 42)::timestamp at time zone 'Asia/Singapore'
),
days as (select k.d, case when k.kind in (0, 1) then 'work' else 'off' end kind from day_kinds(array(select distinct sg::date from a where sg::date < sg_now()::date)) k where not k.skip),
u as (
  select a.trip, a.mode, days.kind, extract(hour from a.sg)::int h, count(distinct days.d) n, percentile_cont(0.5) within group (order by a.minutes) p50
  from a join days on days.d = a.sg::date group by 1, 2, 3, 4
),
hours as (
  select s.trip, s.mode, k.kind, jsonb_agg(case when u.n >= 2 then round(u.p50::numeric) end order by g.h) list
  from (select distinct trip, mode from u) s cross join (values ('work'), ('off')) k(kind) cross join generate_series(0, 23) g(h)
    left join u on u.trip = s.trip and u.mode = s.mode and u.kind = k.kind and u.h = g.h
  group by 1, 2, 3
),
latest as (select max(hour) as hour from a)
select jsonb_build_object(
  'at', (select extract(epoch from hour)::bigint + 41 * 60 from latest),
  'from', (select min(d) from days), 'to', (select max(d) from days),
  'days', (select jsonb_build_object('work', count(*) filter (where kind = 'work'), 'off', count(*) filter (where kind = 'off')) from days),
  'now', (select coalesce(jsonb_object_agg(trip, m), '{}') from (select trip, jsonb_object_agg(mode, round(minutes::numeric)) m from a join latest using (hour) group by trip) x),
  'usual', (select coalesce(jsonb_object_agg(trip, m), '{}') from (
    select trip, jsonb_object_agg(mode, kinds) m from (select trip, mode, jsonb_object_agg(kind, list) kinds from hours group by 1, 2) y group by trip) x))
$$;

revoke all on function public.build_guides() from public, anon, authenticated;
grant execute on function public.build_guides() to service_role;
