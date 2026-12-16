-- Smaller snapshot.json (it is the main egress cost): zones without any data are omitted,
-- leg sources are one letter each (l=live, h=history, t=timetable, d=default).
create or replace function build_snapshot() returns jsonb
language sql stable security definer set search_path = public as $$
  with t as (select extract(dow from sg_now())::int dow, extract(hour from sg_now())::int hr)
  select jsonb_build_object(
    'generated_at', now(),
    'computed_at', (select max(computed_at) from zone_live),
    'zones', (select coalesce(jsonb_object_agg(zone_id, jsonb_build_array(active, level, dwell_p50, dwell_p80, trend)), '{}')
              from zone_live zl join places p on p.id = zl.zone_id
              where zl.active is not null or zl.level is not null or zl.dwell_p50 is not null),
    'journeys', (select coalesce(jsonb_object_agg(option_id, jsonb_build_array(total_min, left(confidence, 1), reports,
                    (select jsonb_agg(round((l->>'m')::numeric)) from jsonb_array_elements(legs) l),
                    (select string_agg(left(l->>'s', 1), '') from jsonb_array_elements(legs) l), reason)), '{}')
                 from journey_live where computed_at > now() - interval '10 minutes'),
    'best_time', (select coalesce(jsonb_object_agg(journey, hours), '{}') from (
        select b.journey, jsonb_agg(jsonb_build_array(((t.hr + o) % 24), round(b.total_p50::numeric)) order by o) hours
        from t cross join generate_series(0, 5) o
        join journey_baseline b on b.dow = case when t.hr + o >= 24 then (t.dow + 1) % 7 else t.dow end and b.hour = (t.hr + o) % 24
        group by b.journey) x))
$$;
revoke all on function build_snapshot() from public, anon, authenticated;
grant execute on function build_snapshot() to service_role;
