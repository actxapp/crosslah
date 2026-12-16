-- JSON documents the Worker copies to Supabase Storage. Service role only. Short keys keep files small.

create or replace function build_network() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'v', (select value #>> '{}' from app_config where key = 'network_version'),
    'generated_at', now(),
    'zones', jsonb_build_object('type', 'FeatureCollection', 'features', (
      select jsonb_agg(jsonb_build_object('type', 'Feature', 'geometry', geom, 'properties', props) order by id) from (
        select id, geom, jsonb_build_object('id', id, 'kind', kind, 'tier', tier, 'crossing', crossing, 'dir', direction, 'name', name,
               'lat', lat, 'lng', lng, 'dwell', typical_dwell_min, 'verified', verified) props from places
        union all
        select id, geom, jsonb_build_object('id', id, 'kind', 'stop', 'role', role, 'place', place_id, 'tier', tier, 'dir', direction,
               'name', name, 'lat', lat, 'lng', lng, 'lta', lta_code, 'verified', verified) from stops) z)),
    'areas', (select jsonb_agg(jsonb_build_object('id', id, 'side', side, 'name', name, 'stops', stops) order by id) from areas),
    'shared_queues', (select jsonb_agg(jsonb_build_object('id', id, 'stop', stop_id, 'dir', direction, 'routes', routes, 'name', name)) from shared_queues),
    'transfers', (select jsonb_agg(jsonb_build_object('from', from_zone, 'to', to_zone, 'walk', walk_min)) from transfers),
    'options', (select jsonb_agg(jsonb_build_object('id', id, 'dir', direction, 'from', from_area, 'to', to_area, 'crossing', crossing,
               'routes', routes, 'board', board_stop, 'alight', alight_stop, 'legs', legs, 'headline', headline) order by id) from journey_options),
    'cameras', (select jsonb_agg(jsonb_build_object('id', id, 'crossing', crossing, 'lat', lat, 'lng', lng, 'name', name, 'views', views) order by id) from cameras),
    'rts', (select value from app_config where key = 'rts'),
    'k', (select value from app_config where key = 'k_anonymity'))
$$;

create or replace function build_routes() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'v', (select value #>> '{}' from app_config where key = 'network_version'),
    'generated_at', now(),
    'routes', (select jsonb_agg(jsonb_build_object(
        'id', r.id, 'operator', r.operator, 'crossing', r.crossing, 'kind', r.kind, 'color', r.color,
        'hw', jsonb_build_array(r.headway_peak_min, r.headway_off_min), 'hours', jsonb_build_array(r.first_bus, r.last_bus),
        'peak_only', r.peak_only, 'verified', r.verified, 'notes', r.notes,
        'patterns', (select jsonb_agg(jsonb_build_object('id', p.id, 'dir', p.direction, 'variant', p.variant, 'rule', p.time_rule, 'calls', p.calls) order by p.id)
                     from route_patterns p where p.route_id = r.id),
        'shared_queues', (select coalesce(jsonb_agg(q.id), '[]') from shared_queues q where r.id = any (q.routes)))
      order by r.kind, r.crossing, r.id) from routes r))
$$;

-- every minute
create or replace function build_snapshot() returns jsonb
language sql stable security definer set search_path = public as $$
  with t as (select extract(dow from sg_now())::int dow, extract(hour from sg_now())::int hr)
  select jsonb_build_object(
    'generated_at', now(),
    'computed_at', (select max(computed_at) from zone_live),
    -- zone: [active|null, level|null, dwell_p50|null, dwell_p80|null, trend]
    'zones', (select coalesce(jsonb_object_agg(zone_id, jsonb_build_array(active, level, dwell_p50, dwell_p80, trend)), '{}')
              from zone_live zl join places p on p.id = zl.zone_id),
    -- option: [total|null, confidence, reports, [leg minutes], [leg sources], reason]
    'journeys', (select coalesce(jsonb_object_agg(option_id, jsonb_build_array(total_min, confidence, reports,
                    (select jsonb_agg(l->'m') from jsonb_array_elements(legs) l),
                    (select jsonb_agg(l->'s') from jsonb_array_elements(legs) l), reason)), '{}')
                 from journey_live where computed_at > now() - interval '10 minutes'),
    -- best time: next 6 hours of typical totals per headline journey
    'best_time', (select coalesce(jsonb_object_agg(journey, hours), '{}') from (
        select b.journey, jsonb_agg(jsonb_build_array(((t.hr + o) % 24), round(b.total_p50::numeric)) order by o) hours
        from t cross join generate_series(0, 5) o
        join journey_baseline b on b.dow = case when t.hr + o >= 24 then (t.dow + 1) % 7 else t.dow end and b.hour = (t.hr + o) % 24
        group by b.journey) x))
$$;

-- every 3 minutes. Tier 2 stops without data are omitted.
create or replace function build_stops() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'generated_at', now(),
    'computed_at', (select max(computed_at) from stop_live),
    -- stop: [waiting|null, level|null, typical_wait|null, last_departure_epoch_s|null, route_guess|null]
    'stops', (select coalesce(jsonb_object_agg(sl.stop_id, jsonb_build_array(sl.waiting, sl.level, sl.typical_wait_min,
                 extract(epoch from sl.last_departure_at)::bigint, sl.last_departure_route)), '{}')
              from stop_live sl join stops s on s.id = sl.stop_id
              where s.tier = 1 or not sl.suppressed or sl.last_departure_at is not null))
$$;

-- hourly. journey: causeway_sg_to_jb | ... | 'typical'
create or replace function build_history(p_journey text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when p_journey = 'typical' then
    -- historical typical level per stop/zone for the current weekday+hour (for greyed-out Tier 2)
    jsonb_build_object('generated_at', now(), 'levels', (
      select coalesce(jsonb_object_agg(zone_id, lvl), '{}') from (
        select b.zone_id, level_of((b.active_p50 / nullif(avg(b2.active_p50), 0))::real) lvl
        from zone_baseline b join zone_baseline b2 on b2.zone_id = b.zone_id
        where b.dow = extract(dow from sg_now()) and b.hour = extract(hour from sg_now())
        group by b.zone_id, b.active_p50) x where lvl is not null))
  else (
    with o as (select * from journey_options where headline = p_journey),
    ciqs as (select l->>'z' z from o, jsonb_array_elements(o.legs) l where l->>'t' = 'ciq')
    select jsonb_build_object(
      'journey', p_journey, 'generated_at', now(),
      'option', (select id from o),
      -- [epoch_s, total_p50]
      'total', (select coalesce(jsonb_agg(jsonb_build_array(extract(epoch from hour)::bigint, total_p50) order by hour), '[]')
                from journey_hourly where journey = p_journey and hour > now() - interval '7 days'),
      'typical', (select coalesce(jsonb_agg(jsonb_build_array(dow, hour, round(total_p50::numeric)) order by dow, hour), '[]')
                  from journey_baseline where journey = p_journey),
      -- zone: [[epoch_s, active_avg, dwell_p50]]
      'ciq', (select coalesce(jsonb_object_agg(z, (
                 select coalesce(jsonb_agg(jsonb_build_array(extract(epoch from hour)::bigint, active_avg, dwell_p50) order by hour), '[]')
                 from hourly_rollups where zone_id = z and hour > now() - interval '7 days')), '{}') from ciqs))
  ) end
$$;

do $$
declare f text;
begin
  foreach f in array array['build_network()', 'build_routes()', 'build_snapshot()', 'build_stops()', 'build_history(text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

create or replace function network_version() returns text
language sql stable security definer set search_path = public as $$
  select value #>> '{}' from app_config where key = 'network_version'
$$;
revoke all on function network_version() from public, anon, authenticated;
grant execute on function network_version() to service_role;
