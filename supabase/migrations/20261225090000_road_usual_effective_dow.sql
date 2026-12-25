-- v1.6.4: the live road and bus readings' usual ("road" in the snapshot: [minutes now, usual, at]) now uses the
-- day's effective weekday, like every other usual on the server: a public holiday reads the usual Sunday, the weekday
-- before one the usual Friday. On Christmas 2026 (a Friday) the Causeway bus link's 2 min was read against Friday's
-- morning-rush 7 min while the app (v1.6.4) already starts from the Sunday pattern: a holiday's quiet counted twice.
-- build_snapshot as in 20261224120000_zone_spread.sql, with only that one lookup changed.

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
                  where key = 'road_incidents' and (value->>'at')::timestamptz > now() - interval '20 minutes'))
$function$;
