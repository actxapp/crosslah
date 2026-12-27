-- v1.6.16: the Second Link close-up maps are gone (the owner's decision, 27 Dec 2026). The queue length comes from the main
-- traffic maps only, on both crossings. road_queue() loses its p_close setting, and "close" in app_config road_queue does
-- nothing. The rest is as in 20270101090000_road_queue.sql, which explains it. build_snapshot() and the Worker call it by
-- name, so nothing else changes. The dashboard's 20270103100000_drop_road_close.sql then removes the close-ups' table.

drop function public.road_queue(boolean);
create function public.road_queue() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
with rate as (
  select coalesce((select case when jsonb_typeof(value->'min_per_km') = 'number' then least(30, greatest(4, (value->>'min_per_km')::numeric)) end
                   from app_config where key = 'road_queue'), 12) r),
stretch(trip, part, km, place) as (values
  ('causeway_jb_to_sg', 1, 1.44, 'before'), ('causeway_jb_to_sg', 3, 1.13, 'bridge'), ('causeway_jb_to_sg', 4, 0.53, 'bridge'),
  ('second_link_jb_to_sg', 1, 1.58, 'before'), ('second_link_jb_to_sg', 3, 3.72, 'bridge'), ('second_link_jb_to_sg', 4, 0.71, 'bridge'),
  ('second_link_sg_to_jb', 3, 1.47, 'bridge'), ('second_link_sg_to_jb', 4, 3.20, 'bridge')),
recent as (
  select trip, at, mix, max(at) over (partition by trip) newest from admin_road_reads
  where at > now() - interval '35 minutes' and at <= now()),
reads as (
  select r.trip, r.at, s.place,
    case when bool_and(coalesce(r.mix[s.part * 4 - 3], -1) >= 0) then sum((r.mix[s.part * 4] + 0.35 * r.mix[s.part * 4 - 1]) / 100.0 * s.km) end km
  from recent r join stretch s on s.trip = r.trip
  where r.at > r.newest - interval '15 minutes' group by 1, 2, 3),
places as (
  select trip, place, max(at) at, round(avg(km) * (select r from rate), 1) min
  from reads where km is not null group by 1, 2 having max(at) > now() - interval '20 minutes'),
trips as (
  select trip, jsonb_build_object('at', to_char(max(at) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'before', max(min) filter (where place = 'before'), 'bridge', max(min) filter (where place = 'bridge')) o
  from places group by trip)
select jsonb_build_object(
  'rate', (select r from rate),
  'trips', (select coalesce(jsonb_object_agg(trip, o), '{}') from trips))
$$;
revoke all on function public.road_queue() from public, anon, authenticated;
grant execute on function public.road_queue() to service_role;
