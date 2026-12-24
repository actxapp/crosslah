-- v1.6.0 "past weeks" on the hour chart: the minutes crosslah showed for each trip and mode, once an hour (at :37,
-- from the published LTA-side files; workers/edge/src/answers.ts). TomTom results are never stored. Kept 60 days;
-- the history doc carries the last 22 days as `past` (mode -> [[epoch_s of the hour, minutes]]), so the chart can
-- show the same weekday 1, 2 and 3 weeks back.
create table public.answer_hourly (
  trip text not null check (trip in ('causeway_sg_to_jb', 'causeway_jb_to_sg', 'second_link_sg_to_jb', 'second_link_jb_to_sg')),
  mode text not null check (mode in ('car', 'moto', 'bus', 'walk', 'bus_door')),  -- bus_door: door to door, as Trends charts it
  hour timestamptz not null check (hour = date_trunc('hour', hour)),
  minutes real not null check (minutes between 1 and 600),
  primary key (trip, mode, hour)
);
alter table public.answer_hourly enable row level security;
revoke all on public.answer_hourly from anon, authenticated;
create index answer_hourly_hour on public.answer_hourly (hour);

create or replace function public.log_answers(p jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare r jsonb;
begin
  for r in select * from jsonb_array_elements(coalesce(p, '[]')) loop
    begin -- one bad row is skipped, not the whole run
      insert into answer_hourly (trip, mode, hour, minutes)
      values (r->>'trip', r->>'mode', (r->>'hour')::timestamptz, (r->>'minutes')::real)
      on conflict (trip, mode, hour) do update set minutes = excluded.minutes;
    exception when invalid_datetime_format or datetime_field_overflow or invalid_text_representation
              or numeric_value_out_of_range or check_violation or not_null_violation then
      raise warning 'answer_hourly row skipped (%): %', sqlerrm, r;
    end;
  end loop;
  delete from answer_hourly where hour < now() - interval '60 days';
end $function$;
revoke execute on function public.log_answers(jsonb) from public, anon, authenticated;
grant execute on function public.log_answers(jsonb) to service_role;

-- build_history as in 20261216024138_ciq_typical.sql, with `past` added (nothing else changed)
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
                 cross join lateral typical_ciq(z, d, h) tc where tc.minutes is not null)), '{}') from ciqs),
      'past', (select coalesce(jsonb_object_agg(mode, pts), '{}') from (
                 select mode, jsonb_agg(jsonb_build_array(extract(epoch from hour)::bigint, round(minutes::numeric)) order by hour) pts
                 from answer_hourly where trip = p_journey and hour > now() - interval '22 days' group by mode) x))
  ) end
$$;

revoke all on function build_history(text) from public, anon, authenticated;
