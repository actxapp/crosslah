-- Checkpoint (CIQ) queues in Trends: an estimate for every weekday+hour, so days without reports are not empty.
-- Measured usual dwell (zone_baseline, built from k>=5 anonymous reports) wins; otherwise the place's typical
-- dwell scaled by the same typical-week factor the door-to-door estimate uses. Flagged so the app labels it.

create or replace function typical_ciq(p_zone text, p_dow int, p_hr int, out minutes real, out estimate boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(b.dwell_p50, coalesce(p.typical_dwell_min, 10) * prior_factor(p.direction, p_dow, p_hr))::real,
         b.dwell_p50 is null
  from places p left join zone_baseline b on b.zone_id = p.id and b.dow = p_dow and b.hour = p_hr
  where p.id = p_zone
$$;

-- history: adds 'ciq_typical': zone -> [[dow, hour, minutes, 1 if estimate else 0]] (168 cells)
create or replace function build_history(p_journey text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when p_journey = 'typical' then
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
      'total', (select coalesce(jsonb_agg(jsonb_build_array(extract(epoch from hour)::bigint, total_p50) order by hour), '[]')
                from journey_hourly where journey = p_journey and hour > now() - interval '7 days'),
      'typical', (select coalesce(jsonb_agg(jsonb_build_array(d, h, round(tt.minutes::numeric), case when tt.estimate then 1 else 0 end) order by d, h), '[]')
                  from generate_series(0, 6) d cross join generate_series(0, 23) h
                  cross join lateral typical_total(p_journey, d, h) tt where tt.minutes is not null),
      'ciq', (select coalesce(jsonb_object_agg(z, (
                 select coalesce(jsonb_agg(jsonb_build_array(extract(epoch from hour)::bigint, active_avg, dwell_p50) order by hour), '[]')
                 from hourly_rollups where zone_id = z and hour > now() - interval '7 days')), '{}') from ciqs),
      'ciq_typical', (select coalesce(jsonb_object_agg(z, (
                 select jsonb_agg(jsonb_build_array(d, h, round(tc.minutes::numeric), case when tc.estimate then 1 else 0 end) order by d, h)
                 from generate_series(0, 6) d cross join generate_series(0, 23) h
                 cross join lateral typical_ciq(z, d, h) tc where tc.minutes is not null)), '{}') from ciqs))
  ) end
$$;

revoke all on function typical_ciq(text, int, int) from public, anon, authenticated;
revoke all on function build_history(text) from public, anon, authenticated;
