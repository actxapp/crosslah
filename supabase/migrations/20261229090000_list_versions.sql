-- The lists that rarely change (places, stops, routes, trip options, cameras) and the settings published with them get a
-- new version on every edit, however it is made, so the copies kept at the edge and on phones are replaced at once.
-- Before, only the seed script set a version: an edit made straight in a table was never published, and a seeded one
-- took up to 15 minutes plus the edge cache's hour.
--  * list_edited(): sets app_config.network_version; called by the triggers below, once per statement.
--  * build_snapshot: says which version is published ('net') and whether a newer one waits ('net_next'). The Worker
--    reads it each minute and publishes the lists again; open pages see 'net' and fetch them again.
-- These tables are written only by the seed and by hand, never by a job, so the triggers cost nothing day to day.

create or replace function public.list_edited() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into app_config (key, value) values ('network_version', to_jsonb(clock_timestamp()::text))
  on conflict (key) do update set value = excluded.value;
  return null;
end $$;
revoke all on function public.list_edited() from public, anon, authenticated;

create or replace trigger list_edited after insert or update or delete or truncate on places for each statement execute function list_edited();
create or replace trigger list_edited after insert or update or delete or truncate on stops for each statement execute function list_edited();
create or replace trigger list_edited after insert or update or delete or truncate on stop_codes for each statement execute function list_edited();
create or replace trigger list_edited after insert or update or delete or truncate on areas for each statement execute function list_edited();
create or replace trigger list_edited after insert or update or delete or truncate on shared_queues for each statement execute function list_edited();
create or replace trigger list_edited after insert or update or delete or truncate on transfers for each statement execute function list_edited();
create or replace trigger list_edited after insert or update or delete or truncate on journey_options for each statement execute function list_edited();
create or replace trigger list_edited after insert or update or delete or truncate on cameras for each statement execute function list_edited();
create or replace trigger list_edited after insert or update or delete or truncate on routes for each statement execute function list_edited();
create or replace trigger list_edited after insert or update or delete or truncate on route_patterns for each statement execute function list_edited();

-- app_config also holds values the Worker writes every few minutes: only the two published settings count, and only when
-- they really change
create or replace trigger list_edited_new after insert on app_config for each row
  when (new.key in ('rts', 'k_anonymity')) execute function list_edited();
create or replace trigger list_edited_changed after update on app_config for each row
  when (new.key in ('rts', 'k_anonymity') and new.value is distinct from old.value) execute function list_edited();
create or replace trigger list_edited_gone after delete on app_config for each row
  when (old.key in ('rts', 'k_anonymity')) execute function list_edited();

-- build_snapshot as in batch_queries, with 'net' and 'net_next' added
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
    'roads', case when (select value from app_config where key = 'road_parts') = '"on"'::jsonb then road_parts() end)
$function$;
