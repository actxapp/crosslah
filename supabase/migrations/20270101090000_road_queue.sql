-- v1.6.14: how long the car queue is, as minutes, for the car and motorbike time.
-- Design: docs/superpowers/specs/2026-12-27-queue-length-design.md.
--  * road_queue(): from the dashboard's 5-minute road readings (admin_road_reads.mix, per cent of a stretch in green,
--    yellow, red, dark red): (dark red + 0.35 x red) x the stretch's km x the rate, averaged over the trip's newest reading
--    and those up to 15 minutes before it. The newest may be 20 minutes old; the app fades it out from 10 (fresh()).
--    "before": the road before the first checkpoint; "bridge": from there to the second. Phones get minutes only.
--    A place not read for 15 to 20 minutes is null, never clear. Causeway SG -> JB is left out (LTA's own readings follow
--    its queue), and so is the road to Tuas.
--    Second Link: the close-up maps (admin_road_close, the dashboard's migration 20261227060000, which must be there first;
--    newest reading only) are averaged with the main map, each weighed by how fresh it is. "close": false in app_config
--    road_queue leaves them out, and so does p_close false: the hourly log must not keep numbers made from them.
--    rate: minutes per km, app_config road_queue "min_per_km" (4 to 30, else 12), to be corrected from logged crossings.
--  * build_snapshot: as in 20261229090000_list_versions.sql, plus 'queue' while app_config road_queue has "on": true.
--    No row is added here: the switch starts off.
--  * answer_trial.with_queue: the time with the queue, logged every hour whatever the switch says. A row may now have
--    only one of the two new times.

drop function if exists public.road_queue(); -- an earlier draft on a test database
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
maps as (
  select * from places
  union all
  select trip, place, at, round(km::numeric * (select r from rate), 1)
  from admin_road_close
  where p_close and at > now() - interval '20 minutes' and at <= now()
    and not exists (select 1 from app_config where key = 'road_queue' and value->'close' = 'false')),
mixed as (   -- each source counts by its freshness: in full to 10 minutes, then less, nothing at 20 (as fresh() in the app)
  select trip, place, max(at) at, round(sum(min * w) / sum(w), 1) min
  from (select m.*, least(1, 2 - extract(epoch from now() - m.at) / 600) w from maps m) x group by 1, 2),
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

-- build_snapshot as in list_versions, with 'queue' added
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
    -- the version of the published lists, and the newer one that waits for the Worker after an edit (null: none)
    'net', (select value #>> '{}' from app_config where key = 'network_published_version'),
    'net_next', network_publish_needed(),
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
    'roads', case when (select value from app_config where key = 'road_parts') = '"on"'::jsonb then road_parts() end,
    -- v1.6.14 queue: minutes of standing cars per trip (road_queue), only while the switch is on
    'queue', case when (select value->'on' from app_config where key = 'road_queue') = 'true'::jsonb then road_queue() end)
$function$;
revoke all on function public.build_snapshot() from public, anon, authenticated;
grant execute on function public.build_snapshot() to service_role;

alter table public.answer_trial alter column with_flow drop not null;
alter table public.answer_trial add column with_queue real check (with_queue between 1 and 600);
alter table public.answer_trial add constraint answer_trial_one_new check (with_flow is not null or with_queue is not null);

-- log_answer_trial as in batch_queries, with with_queue added
create or replace function public.log_answer_trial(p jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare r jsonb;
begin
  begin
    insert into answer_trial (trip, mode, hour, without, with_flow, with_queue)
    select e->>'trip', e->>'mode', (e->>'hour')::timestamptz, (e->>'without')::real, (e->>'with_flow')::real, (e->>'with_queue')::real
    from jsonb_array_elements(coalesce(p, '[]')) q(e)
    on conflict (trip, mode, hour) do update set without = excluded.without, with_flow = excluded.with_flow, with_queue = excluded.with_queue;
  exception when others then   -- a bad row (or, for an upsert, the same row twice): one at a time, as before
    raise warning 'log_answer_trial: batch insert failed (%), row by row', sqlerrm;
    for r in select * from jsonb_array_elements(coalesce(p, '[]')) loop
      begin -- one bad row is skipped, not the whole run
        insert into answer_trial (trip, mode, hour, without, with_flow, with_queue)
        values (r->>'trip', r->>'mode', (r->>'hour')::timestamptz, (r->>'without')::real, (r->>'with_flow')::real, (r->>'with_queue')::real)
        on conflict (trip, mode, hour) do update set without = excluded.without, with_flow = excluded.with_flow, with_queue = excluded.with_queue;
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
