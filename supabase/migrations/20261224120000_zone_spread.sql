-- v1.6.0: the spread of the shared checkpoint times, for a range instead of one number.
-- Still only with at least k (5) people: p10/p20/p90 and the number of separate 3-minute exit windows are null below
-- that, like p50/p80. People who left within the same few minutes (one bus) fall in one window, so few windows mean
-- few independent readings. The number of exits (people who crossed) is published too, again only at k or more.
-- Appended to the published zones arrays so older app versions keep reading theirs.
alter table zone_live add column if not exists dwell_p10 real, add column if not exists dwell_p20 real,
  add column if not exists dwell_p90 real, add column if not exists exit_windows int;

create or replace function refresh_zone_live() returns void
language sql security definer set search_path = public as $$
  with t as (select extract(dow from sg_now())::int dow, extract(hour from sg_now())::int hr),
  act as (
    select zone_id, count(*)::int n from visits
    where exited_at is null and last_seen_at > now() - interval '6 minutes' and entered_at > now() - interval '4 hours'
    group by zone_id),
  dw as (
    select zone_id, count(*)::int n,
      percentile_cont(0.5) within group (order by extract(epoch from exited_at - entered_at) / 60) p50,
      percentile_cont(0.8) within group (order by extract(epoch from exited_at - entered_at) / 60) p80,
      percentile_cont(0.1) within group (order by extract(epoch from exited_at - entered_at) / 60) p10,
      percentile_cont(0.2) within group (order by extract(epoch from exited_at - entered_at) / 60) p20,
      percentile_cont(0.9) within group (order by extract(epoch from exited_at - entered_at) / 60) p90,
      count(distinct floor(extract(epoch from exited_at) / 180))::int windows   -- separate 3-minute exit windows
    from visits
    where exited_at > now() - interval '30 minutes'
      and exited_at - entered_at between interval '20 seconds' and interval '4 hours'   -- impossible values dropped
    group by zone_id),
  calc as (
    select z.id, z.tier, z.typical_dwell_min, k_for(z.tier) k, coalesce(a.n, 0) n_act, coalesce(d.n, 0) n_ex, d.p50, d.p80, d.p10, d.p20, d.p90, d.windows,
           b.active_p50, b.dwell_p50 b_dwell
    from zones z cross join t
    left join act a on a.zone_id = z.id
    left join dw d on d.zone_id = z.id
    left join zone_baseline b on b.zone_id = z.id and b.dow = t.dow and b.hour = t.hr)
  insert into zone_live as zl (zone_id, computed_at, active, dwell_p50, dwell_p80, n_exits, level, baseline_active, trend, suppressed,
                               dwell_p10, dwell_p20, dwell_p90, exit_windows)
  select id, now(),
    case when n_act >= k then n_act end,
    case when n_ex >= k then round(p50::numeric, 1) end,
    case when n_ex >= k then round(p80::numeric, 1) end,
    n_ex,
    case when n_act >= k or n_ex >= k then level_of(greatest(
        case when n_act >= k then n_act / greatest(coalesce(active_p50, n_act), 1) end,
        case when n_ex >= k then p50 / greatest(coalesce(b_dwell, typical_dwell_min), 1) end)::real) end,
    active_p50,
    0,
    not (n_act >= k or n_ex >= k),
    case when n_ex >= k then round(p10::numeric, 1) end,
    case when n_ex >= k then round(p20::numeric, 1) end,
    case when n_ex >= k then round(p90::numeric, 1) end,
    case when n_ex >= k then windows end
  from calc
  on conflict (zone_id) do update set
    trend = case when excluded.active is null or zl.active is null then 0
                 when excluded.active - zl.active >= 2 then 1 when zl.active - excluded.active >= 2 then -1 else 0 end,
    computed_at = excluded.computed_at, active = excluded.active, dwell_p50 = excluded.dwell_p50, dwell_p80 = excluded.dwell_p80,
    n_exits = excluded.n_exits, level = excluded.level, baseline_active = excluded.baseline_active, suppressed = excluded.suppressed,
    dwell_p10 = excluded.dwell_p10, dwell_p20 = excluded.dwell_p20, dwell_p90 = excluded.dwell_p90, exit_windows = excluded.exit_windows;
$$;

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
                 (select round(road_usual(s.route, t.dow, t.hr)::numeric, 1) from t),
                 extract(epoch from s.at)::bigint)), '{}')
             from (select distinct on (route) route, minutes, at from road_samples
                   where at > now() - interval '20 minutes' order by route, at desc) s),
    'incidents', (select coalesce(value->'items', '[]') from app_config
                  where key = 'road_incidents' and (value->>'at')::timestamptz > now() - interval '20 minutes'))
$function$;
