-- v1.8.0: the map queue on every trip (recorded first), and its length in km for visitors.
-- Design: docs/superpowers/specs/2026-12-30-queue-every-trip-design.md.
-- The dashboard's 20270103120000_admin_road_timeline.sql must be there first: it makes admin_road_far.
--  * queue_stretches(): the road stretches the maps are read on, in one place. base: counted by road_queue() until now.
--    far: how much further back admin_road_far reaches from the first stretch (null: the map ends there).
--  * road_queue(p_all): as in 20270103090000_queue_main_maps_only.sql, and exactly its result without "all". With it, every
--    stretch of every trip, and the road further back for a reading whose first stretch is at least 95% red or dark red: a
--    gap means the queue has ended. "all": the call's word, else app_config road_queue "all": true, else no.
--    build_snapshot() and an older Worker call it by name, without a setting.
--  * queue_km(): per trip, "q": for the road before the first checkpoint, the bridge and the road before the second, the km
--    of slow (red) and jammed (dark red) road, averaged as road_queue() does, and the stretch's length; null: not read, or
--    full while the road further back was not read (its length is not known; road_queue() then counts the first stretch).
--    "was": the queue of those three 25 to 40 minutes before the newest reading; null: not known. Red counts in full here: a visitor
--    asks how long the queue is. road_queue() counts it 0.35, because it moves.
--  * road_parts(): as in 20261227090000_road_parts.sql, plus queue_km() on each trip while app_config queue_km is "on".
--    No row is added here: the switch starts off.
--  * road_kind_usuals(): as in 20270104090000_plan_tab.sql, plus each cell's usual km of queue on those three stretches,
--    by the rules of queue_km() (3+ days; null: too few), while the same switch is on. For Trends.
--    The road before the first checkpoint counts only from when admin_road_far begins (30 Dec 2026; later, 60 days back),
--    except to Tuas, where nothing is read further back: older days would make the usual shorter than it is.
--  * answer_trial.with_all: the time with road_queue(true), logged every hour whatever the switches say.

create function public.queue_stretches() returns table (trip text, part int, km numeric, base boolean, far numeric)
language sql immutable set search_path = public, pg_temp as $$
values
  ('causeway_sg_to_jb', 1, 1.12, false, 0.68), ('causeway_sg_to_jb', 3, 1.07, false, null), ('causeway_sg_to_jb', 4, 0.61, false, null),
  ('causeway_jb_to_sg', 1, 1.44, true, 0.44), ('causeway_jb_to_sg', 3, 1.13, true, null), ('causeway_jb_to_sg', 4, 0.53, true, null),
  ('second_link_sg_to_jb', 1, 1.46, false, null), ('second_link_sg_to_jb', 3, 1.47, true, null), ('second_link_sg_to_jb', 4, 3.20, true, null),
  ('second_link_jb_to_sg', 1, 1.58, true, 1.81), ('second_link_jb_to_sg', 3, 3.72, true, null), ('second_link_jb_to_sg', 4, 0.71, true, null)
$$;
revoke all on function public.queue_stretches() from public, anon, authenticated;
grant execute on function public.queue_stretches() to service_role;

drop function public.road_queue();
create function public.road_queue(p_all boolean default null) returns jsonb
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
select jsonb_build_object(
  'rate', (select r from setting),
  'trips', (select coalesce(jsonb_object_agg(trip, o), '{}') from trips))
$$;
revoke all on function public.road_queue(boolean) from public, anon, authenticated;
grant execute on function public.road_queue(boolean) to service_role;

create function public.queue_km() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
with recent as (
  select trip, at, mix, max(at) over (partition by trip) newest from admin_road_reads
  where at > now() - interval '60 minutes' and at <= now()),
km as (   -- one row per reading and stretch; slow and jam are null where it was not read, or full with nothing read further back
  select r.trip, r.at, r.newest, s.part, s.km + coalesce(s.far, 0) len,
    case when m.known then m.red / 100.0 * s.km + case when m.red + m.dark >= 95 then coalesce(f.mix[3] / 100.0 * s.far, 0) else 0 end end slow,
    case when m.known then m.dark / 100.0 * s.km + case when m.red + m.dark >= 95 then coalesce(f.mix[4] / 100.0 * s.far, 0) else 0 end end jam
  from recent r join queue_stretches() s on s.trip = r.trip
  left join admin_road_far f on s.far is not null and f.trip = r.trip and f.at = r.at
  cross join lateral (select r.mix[s.part * 4 - 1] red, r.mix[s.part * 4] dark,
    r.mix[s.part * 4 - 3] >= 0 and not (s.far is not null and f.mix is null and r.mix[s.part * 4 - 1] + r.mix[s.part * 4] >= 95) known) m
  where r.newest > now() - interval '20 minutes'),
parts as (
  select trip, part, case when max(at) filter (where slow is not null) > now() - interval '20 minutes'
    then jsonb_build_array(round(avg(slow), 2), round(avg(jam), 2), round(max(len), 2)) end o
  from km where at > newest - interval '15 minutes' group by trip, part),
past as (
  select trip, part, round(avg(slow + jam), 2) km from km
  where at <= newest - interval '25 minutes' and at > newest - interval '40 minutes' group by trip, part)
select coalesce(jsonb_object_agg(trip, jsonb_build_object('q', q, 'was', (select jsonb_agg(km order by part) from past where past.trip = p.trip))), '{}')
from (select trip, jsonb_agg(o order by part) q from parts group by trip) p
$$;
revoke all on function public.queue_km() from public, anon, authenticated;
grant execute on function public.queue_km() to service_role;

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
  from cur),
len as materialized (   -- v1.8.0: the queue in km, only while the switch is on
  select case when (select value from app_config where key = 'queue_km') = '"on"'::jsonb then queue_km() end k)
select case when count(*) = 0 then null else jsonb_build_object('trips', (
  select jsonb_object_agg(trip, jsonb_build_object('at', to_char(newest at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'r', rws)
    || coalesce((select k->trip from len), '{}'))
  from (select trip, newest, jsonb_agg(rw order by at desc) rws from lv group by trip, newest) t)) end
from lv
$$;

create or replace function public.road_kind_usuals(p_trips text[]) returns table (trip text, doc jsonb)
language sql stable security definer set search_path = public, pg_temp as $$
with len as (   -- v1.8.0: only while the switch is on
  select q.trip, max(q.km) filter (where q.part = 1) l1, max(q.far) l1f, max(q.km) filter (where q.part = 3) l3, max(q.km) filter (where q.part = 4) l4
  from queue_stretches() q where exists (select 1 from app_config where key = 'queue_km' and value = '"on"') group by q.trip),
r as (
  select a.trip, (a.at at time zone 'Asia/Singapore') sg, nullif(a.parts[1], 'NaN'::real) p1, nullif(a.parts[3], 'NaN'::real) p3, nullif(a.parts[4], 'NaN'::real) p4,
    case when a.mix[1] >= 0 and (l.l1f is null or a.at >= (select min(at) from admin_road_far) and (f.mix is not null or a.mix[3] + a.mix[4] < 95))
      then (a.mix[3] + a.mix[4]) / 100.0 * l.l1 + case when a.mix[3] + a.mix[4] >= 95 then coalesce((f.mix[3] + f.mix[4]) / 100.0 * l.l1f, 0) else 0 end end k1,
    case when a.mix[9] >= 0 then (a.mix[11] + a.mix[12]) / 100.0 * l.l3 end k3,
    case when a.mix[13] >= 0 then (a.mix[15] + a.mix[16]) / 100.0 * l.l4 end k4
  from admin_road_reads a left join len l on l.trip = a.trip left join admin_road_far f on l.l1f is not null and f.trip = a.trip and f.at = a.at
  where a.trip = any (p_trips) and a.at > now() - interval '15 weeks' and a.at <= now()),
h as (
  select r.trip, sg::date d, extract(hour from sg)::int hr, avg(p1) p1, avg(p3) p3, avg(p4) p4, avg(k1) k1, avg(k3) k3, avg(k4) k4
  from r where sg::date < sg_now()::date group by 1, 2, 3),
k as (select x.kind, h.* from h join day_kinds(array(select distinct h.d from h)) x on x.d = h.d where not x.skip),
days as (
  select q.trip, q.kind, count(*) n, min(q.d) a, max(q.d) b from (select k.trip, k.kind, k.d from k group by 1, 2, 3 having count(*) >= 12) q group by 1, 2),
cells as (
  select k.trip, k.kind, k.hr, count(*) n, avg(p1) p1, avg(p3) p3, avg(p4) p4,
    case when count(k1) >= 3 then round(avg(k1), 2) end k1, case when count(k3) >= 3 then round(avg(k3), 2) end k3, case when count(k4) >= 3 then round(avg(k4), 2) end k4
  from k group by 1, 2, 3 having count(*) >= 3)
select t.trip, jsonb_build_object(
  'days', coalesce((select jsonb_object_agg((array['work', 'eve', 'off', 'last'])[y.kind + 1], jsonb_build_array(y.n, y.a, y.b)) from days y where y.trip = t.trip), '{}'),
  'cells', coalesce((select jsonb_agg(jsonb_build_array(c.kind, c.hr, road_level(c.p1), road_level(c.p3), road_level(c.p4), c.n)
    || case when exists (select 1 from len) then jsonb_build_array(c.k1, c.k3, c.k4) else '[]' end order by c.kind, c.hr) from cells c where c.trip = t.trip), '[]'))
from (select distinct k.trip from k) t
$$;

alter table public.answer_trial add column with_all real check (with_all between 1 and 600);
alter table public.answer_trial drop constraint answer_trial_one_new;
alter table public.answer_trial add constraint answer_trial_one_new check (with_flow is not null or with_queue is not null or with_all is not null);

-- log_answer_trial as in 20270101090000_road_queue.sql, with with_all added
create or replace function public.log_answer_trial(p jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare r jsonb;
begin
  begin
    insert into answer_trial (trip, mode, hour, without, with_flow, with_queue, with_all)
    select e->>'trip', e->>'mode', (e->>'hour')::timestamptz, (e->>'without')::real, (e->>'with_flow')::real, (e->>'with_queue')::real, (e->>'with_all')::real
    from jsonb_array_elements(coalesce(p, '[]')) q(e)
    on conflict (trip, mode, hour) do update set without = excluded.without, with_flow = excluded.with_flow, with_queue = excluded.with_queue, with_all = excluded.with_all;
  exception when others then   -- a bad row (or, for an upsert, the same row twice): one at a time, as before
    raise warning 'log_answer_trial: batch insert failed (%), row by row', sqlerrm;
    for r in select * from jsonb_array_elements(coalesce(p, '[]')) loop
      begin -- one bad row is skipped, not the whole run
        insert into answer_trial (trip, mode, hour, without, with_flow, with_queue, with_all)
        values (r->>'trip', r->>'mode', (r->>'hour')::timestamptz, (r->>'without')::real, (r->>'with_flow')::real, (r->>'with_queue')::real, (r->>'with_all')::real)
        on conflict (trip, mode, hour) do update set without = excluded.without, with_flow = excluded.with_flow, with_queue = excluded.with_queue, with_all = excluded.with_all;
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
