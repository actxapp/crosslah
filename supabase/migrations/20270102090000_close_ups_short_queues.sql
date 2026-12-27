-- v1.6.15: on the Second Link the main traffic map decides how long the queue is, as on the Causeway (the owner's decision,
-- 27 Dec 2026). The close-up maps (admin_road_close) are only for really short queues: where the main map shows less, they
-- raise the queue to what they show, half a km at most. They never shorten its queue or replace a missing reading.
-- Before, the two were averaged. The rest of road_queue() is as in 20270101090000_road_queue.sql, which explains it.

create or replace function public.road_queue(p_close boolean default true) returns jsonb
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
closeups as (   -- minutes of a short queue: half a km at most, fading from 10 minutes old to nothing at 20 (as fresh() in the app)
  select trip, place, round(least(km::numeric, 0.5) * (select r from rate) * least(1, 2 - extract(epoch from now() - at) / 600), 1) min
  from admin_road_close
  where p_close and at > now() - interval '20 minutes' and at <= now()
    and not exists (select 1 from app_config where key = 'road_queue' and value->'close' = 'false')),
mixed as (   -- the main map decides, with its own time; greatest() skips a close-up that is not there
  select p.trip, p.place, p.at, greatest(p.min, c.min) min
  from places p left join closeups c on c.trip = p.trip and c.place = p.place),
trips as (
  select trip, jsonb_build_object('at', to_char(max(at) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'before', max(min) filter (where place = 'before'), 'bridge', max(min) filter (where place = 'bridge')) o
  from mixed group by trip)
select jsonb_build_object(
  'rate', (select r from rate),
  'trips', (select coalesce(jsonb_object_agg(trip, o), '{}') from trips))
$$;
revoke all on function public.road_queue(boolean) from public, anon, authenticated;
grant execute on function public.road_queue(boolean) to service_role;
