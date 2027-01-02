-- v2.2.0: long queues told honestly. Design: docs/superpowers/specs/2027-01-02-long-queues-design.md.
--  * road_queue_long(): the queue of every trip, the road further back counted as in road_queue(true), with two differences.
--    The minutes one km takes rise with how much of the way is full: min_per_km up to half of it, full_min_per_km (25) when all
--    of it is jammed. app_config road_queue "by_trip": {"causeway_sg_to_jb": [12, 25]} sets both for one trip. And "open": the
--    road before the first checkpoint is at least 95% red or dark red to the end of what is read (full while the road further
--    back was not read counts as full), so the queue may go on. Per trip "rate": the minutes used, for the road behind the maps.
--  * road_queue(): as in 20270106090000_queue_every_trip.sql, but gives road_queue_long() when it is called without an answer to
--    "all" and app_config road_queue has "long": true. The switch is not set here. build_snapshot() calls it that way.
--  * answer_trial: with_long, its range and whether it was open, logged every hour whatever the switch says.

create function public.road_queue_long() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
with cfg as (select value v from app_config where key = 'road_queue'),
base as (
  select coalesce((select case when jsonb_typeof(v->'min_per_km') = 'number' then least(30, greatest(4, (v->>'min_per_km')::numeric)) end from cfg), 12) r,
    coalesce((select case when jsonb_typeof(v->'full_min_per_km') = 'number' then least(60, greatest(4, (v->>'full_min_per_km')::numeric)) end from cfg), 25) f),
rates as (   -- the two rates of each trip; the full one is never under the ordinary one
  select t.trip, t.r, greatest(t.r, t.f) f from (
    select s.trip, least(30, greatest(4, case when o.ok then (o.a->>0)::numeric else b.r end)) r, least(60, greatest(4, case when o.ok then (o.a->>1)::numeric else b.f end)) f
    from (select distinct trip from queue_stretches()) s cross join base b
    left join lateral (select x a, jsonb_typeof(x) = 'array' and jsonb_typeof(x->0) = 'number' and jsonb_typeof(x->1) = 'number' ok
      from (select v->'by_trip'->s.trip x from cfg) y) o on true) t),
recent as (
  select trip, at, mix, max(at) over (partition by trip) newest from admin_road_reads
  where at > now() - interval '35 minutes' and at <= now()),
reads as (   -- km: jammed road in full, slow road 0.35 of it, as road_queue(); full: how much of the first stretch is red, to its end
  select r.trip, r.at, case s.part when 1 then 'before' else 'bridge' end place,
    case when bool_and(r.mix[s.part * 4 - 3] >= 0) then sum((m.dark + 0.35 * m.red) / 100.0 * s.km
      + case when m.dark + m.red >= 95 then coalesce((f.mix[4] + 0.35 * f.mix[3]) / 100.0 * s.far, 0) else 0 end) end km,
    sum((m.dark + m.red) / 100.0 * s.km + case when m.dark + m.red >= 95 then coalesce((f.mix[4] + f.mix[3]) / 100.0, 1) * coalesce(s.far, 0) else 0 end)
      / sum(s.km + coalesce(s.far, 0)) filled
  from recent r join queue_stretches() s on s.trip = r.trip
  cross join lateral (select r.mix[s.part * 4 - 1] red, r.mix[s.part * 4] dark) m
  left join admin_road_far f on s.far is not null and f.trip = r.trip and f.at = r.at
  where r.at > r.newest - interval '15 minutes' group by 1, 2, 3),
places as (
  select trip, place, max(at) at, avg(km) km, avg(filled) filled
  from reads where km is not null group by 1, 2 having max(at) > now() - interval '20 minutes'),
way as (   -- how full the whole way is: a place not read counts as free
  select p.trip, max(p.at) at, max(p.km) filter (where place = 'before') before, max(p.km) filter (where place = 'bridge') bridge,
    coalesce(max(p.filled) filter (where place = 'before'), 0) >= 0.95 "open",
    sum(p.km) / (select sum(q.km + coalesce(q.far, 0)) from queue_stretches() q where q.trip = p.trip) fill
  from places p group by p.trip),
timed as (select w.*, round(x.r + (x.f - x.r) * least(1, greatest(0, (w.fill - 0.5) / 0.5)), 1) rate from way w join rates x using (trip))
select jsonb_build_object('rate', (select r from base), 'v', 2,
  'trips', (select coalesce(jsonb_object_agg(trip, jsonb_build_object('at', to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'before', round(before * rate, 1), 'bridge', round(bridge * rate, 1), 'rate', rate, 'open', "open")), '{}') from timed))
$$;
revoke all on function public.road_queue_long() from public, anon, authenticated;
grant execute on function public.road_queue_long() to service_role;

create or replace function public.road_queue(p_all boolean default null) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
with setting as (
  select coalesce(p_all, (select value->'all' = 'true'::jsonb from app_config where key = 'road_queue'), false) everything,
    coalesce((select case when jsonb_typeof(value->'min_per_km') = 'number' then least(30, greatest(4, (value->>'min_per_km')::numeric)) end
              from app_config where key = 'road_queue'), 12) r),
stretch as (
  select s.trip, s.part, s.km, case s.part when 1 then 'before' else 'bridge' end place, case when c.everything then s.far end far
  from queue_stretches() s cross join setting c where c.everything or s.base),
recent as (
  select trip, at, mix, max(at) over (partition by trip) newest from admin_road_reads
  where at > now() - interval '35 minutes' and at <= now()),
reads as (
  select r.trip, r.at, s.place,
    case when bool_and(coalesce(r.mix[s.part * 4 - 3], -1) >= 0) then sum((r.mix[s.part * 4] + 0.35 * r.mix[s.part * 4 - 1]) / 100.0 * s.km
      + case when r.mix[s.part * 4] + r.mix[s.part * 4 - 1] >= 95 then coalesce((f.mix[4] + 0.35 * f.mix[3]) / 100.0 * s.far, 0) else 0 end) end km
  from recent r join stretch s on s.trip = r.trip
  left join admin_road_far f on s.far is not null and f.trip = r.trip and f.at = r.at
  where r.at > r.newest - interval '15 minutes' group by 1, 2, 3),
places as (
  select trip, place, max(at) at, round(avg(km) * (select r from setting), 1) min
  from reads where km is not null group by 1, 2 having max(at) > now() - interval '20 minutes'),
trips as (
  select trip, jsonb_build_object('at', to_char(max(at) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'before', max(min) filter (where place = 'before'), 'bridge', max(min) filter (where place = 'bridge')) o
  from places group by trip)
select case when p_all is null and (select value->'long' from app_config where key = 'road_queue') = 'true'::jsonb then road_queue_long()
  else jsonb_build_object(
    'rate', (select r from setting),
    'trips', (select coalesce(jsonb_object_agg(trip, o), '{}') from trips)) end
$$;
revoke all on function public.road_queue(boolean) from public, anon, authenticated;
grant execute on function public.road_queue(boolean) to service_role;

alter table public.answer_trial add column with_long real check (with_long between 1 and 600), add column long_lo real, add column long_hi real, add column long_open boolean;
alter table public.answer_trial drop constraint answer_trial_one_new;
alter table public.answer_trial add constraint answer_trial_one_new check (with_flow is not null or with_queue is not null or with_all is not null or with_long is not null);

-- log_answer_trial as in 20270106090000_queue_every_trip.sql, with the four columns added
create or replace function public.log_answer_trial(p jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare r jsonb;
begin
  begin
    insert into answer_trial (trip, mode, hour, without, with_flow, with_queue, with_all, with_long, long_lo, long_hi, long_open)
    select e->>'trip', e->>'mode', (e->>'hour')::timestamptz, (e->>'without')::real, (e->>'with_flow')::real, (e->>'with_queue')::real, (e->>'with_all')::real,
      (e->>'with_long')::real, (e->>'long_lo')::real, (e->>'long_hi')::real, (e->>'long_open')::boolean
    from jsonb_array_elements(coalesce(p, '[]')) q(e)
    on conflict (trip, mode, hour) do update set without = excluded.without, with_flow = excluded.with_flow, with_queue = excluded.with_queue, with_all = excluded.with_all,
      with_long = excluded.with_long, long_lo = excluded.long_lo, long_hi = excluded.long_hi, long_open = excluded.long_open;
  exception when others then   -- a bad row (or, for an upsert, the same row twice): one at a time, as before
    raise warning 'log_answer_trial: batch insert failed (%), row by row', sqlerrm;
    for r in select * from jsonb_array_elements(coalesce(p, '[]')) loop
      begin -- one bad row is skipped, not the whole run
        insert into answer_trial (trip, mode, hour, without, with_flow, with_queue, with_all, with_long, long_lo, long_hi, long_open)
        values (r->>'trip', r->>'mode', (r->>'hour')::timestamptz, (r->>'without')::real, (r->>'with_flow')::real, (r->>'with_queue')::real, (r->>'with_all')::real,
          (r->>'with_long')::real, (r->>'long_lo')::real, (r->>'long_hi')::real, (r->>'long_open')::boolean)
        on conflict (trip, mode, hour) do update set without = excluded.without, with_flow = excluded.with_flow, with_queue = excluded.with_queue, with_all = excluded.with_all,
          with_long = excluded.with_long, long_lo = excluded.long_lo, long_hi = excluded.long_hi, long_open = excluded.long_open;
      exception when invalid_datetime_format or datetime_field_overflow or invalid_text_representation
                or numeric_value_out_of_range or check_violation or not_null_violation then
        raise warning 'answer_trial row skipped (%): %', sqlerrm, r;
      end;
    end loop;
  end;
  delete from answer_trial where hour < now() - interval '60 days';
end $function$;
revoke all on function public.log_answer_trial(jsonb) from public, anon, authenticated;
grant execute on function public.log_answer_trial(jsonb) to service_role;
