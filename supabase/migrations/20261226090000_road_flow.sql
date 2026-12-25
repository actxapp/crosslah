-- v1.6.6: the dashboard's 5-minute road readings (admin_road_reads, from 25 Dec 2026) inside the car time, as a
-- "slower or quicker than usual" factor per trip and part. Design: docs/superpowers/specs/2026-12-25-road-flow-in-estimate-design.md.
--  * road_flow(): (1 + score now) / (1 + usual score), kept within 0.6-2.5, rounded to 0.1. Usual: the same effective weekday
--    (a holiday reads Sunday) and Singapore hour on 3+ earlier days, else that hour on all earlier days (3+), else none.
--    Today is left out of the usual, so a jam today does not hide itself. A reading older than 20 minutes gives nothing.
--    Reading 1 (before the first checkpoint) -> that checkpoint, 3 (bridge) -> bridge, 4 (before the second) -> that
--    checkpoint. 2 and 5 (inside the checkpoints) are not used: the booths are always red on the maps.
--  * build_snapshot: as in 20261225090000_road_usual_effective_dow.sql, plus 'flow' while app_config road_flow = "on".
--    No row is added here: the switch starts off. Phones get the factors and the time only.
--  * answer_trial / log_answer_trial: each hour the Worker saves the car and motorbike time with and without the factors,
--    whatever the switch says, for the owner to compare before turning it on. answer_hourly never has the factors.

create or replace function public.road_flow() returns jsonb
language sql stable security definer set search_path = public as $$
with latest as (
  select distinct on (trip) trip, at, parts, (at at time zone 'Asia/Singapore') sg from admin_road_reads
  where at > now() - interval '20 minutes' and at <= now() order by trip, at desc),
k as (select trip, at, parts, sg, effective_dow(sg::date) edow, extract(hour from sg)::int hr from latest),
daily as (
  select r.trip, (r.at at time zone 'Asia/Singapore')::date d, u.i, avg(u.s) s
  from admin_road_reads r join k on k.trip = r.trip
  cross join lateral unnest(r.parts) with ordinality u(s, i)
  where r.at > now() - interval '15 weeks' and r.at <= now() and u.i in (1, 3, 4) and u.s is not null and u.s <> 'NaN'::real
    and extract(hour from r.at at time zone 'Asia/Singapore')::int = k.hr
    and (r.at at time zone 'Asia/Singapore')::date < k.sg::date
  group by 1, 2, 3),
usual as (
  select d.trip, d.i,
    avg(d.s) filter (where effective_dow(d.d) = k.edow) s_dow, count(*) filter (where effective_dow(d.d) = k.edow) n_dow,
    avg(d.s) s_all, count(*) n_all
  from daily d join k on k.trip = d.trip group by d.trip, d.i),
f as (
  select k.trip, k.at,
    case u.i when 3 then 'bridge' when 1 then case when k.trip like '%sg_to_jb' then 'sg' else 'jb' end
             else case when k.trip like '%sg_to_jb' then 'jb' else 'sg' end end part,
    case when u.n_dow >= 3 then round(least(2.5, greatest(0.6, (1 + k.parts[u.i]) / (1 + u.s_dow)))::numeric, 1)
         when u.n_all >= 3 then round(least(2.5, greatest(0.6, (1 + k.parts[u.i]) / (1 + u.s_all)))::numeric, 1) end factor
  from k join usual u on u.trip = k.trip
  where k.parts[u.i] is not null and k.parts[u.i] <> 'NaN'::real)
select case when count(*) = 0 then null else jsonb_build_object(
  'at', to_char(min(at) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  'trips', (select jsonb_object_agg(trip, o) from (select trip, jsonb_object_agg(part, factor) o from f where factor is not null group by trip) x)) end
from f where factor is not null

$$;
revoke all on function public.road_flow() from public, anon, authenticated;
grant execute on function public.road_flow() to service_role;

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
                  where key = 'road_incidents' and (value->>'at')::timestamptz > now() - interval '20 minutes'),
    -- v1.6.6 flow: the road readings' factor per trip and part (road_flow), only while the switch is on
    'flow', case when (select value from app_config where key = 'road_flow') = '"on"'::jsonb then road_flow() end)
$function$;

revoke all on function public.build_snapshot() from public, anon, authenticated;
grant execute on function public.build_snapshot() to service_role;

create table public.answer_trial (
  trip text not null check (trip in ('causeway_sg_to_jb', 'causeway_jb_to_sg', 'second_link_sg_to_jb', 'second_link_jb_to_sg')),
  mode text not null check (mode in ('car', 'moto')),
  hour timestamptz not null check (hour = date_trunc('hour', hour)),
  without real not null check (without between 1 and 600),
  with_flow real not null check (with_flow between 1 and 600),
  primary key (trip, mode, hour)
);
alter table public.answer_trial enable row level security;
revoke all on public.answer_trial from anon, authenticated;

create or replace function public.log_answer_trial(p jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare r jsonb;
begin
  for r in select * from jsonb_array_elements(coalesce(p, '[]')) loop
    begin -- one bad row is skipped, not the whole run
      insert into answer_trial (trip, mode, hour, without, with_flow)
      values (r->>'trip', r->>'mode', (r->>'hour')::timestamptz, (r->>'without')::real, (r->>'with_flow')::real)
      on conflict (trip, mode, hour) do update set without = excluded.without, with_flow = excluded.with_flow;
    exception when invalid_datetime_format or datetime_field_overflow or invalid_text_representation
              or numeric_value_out_of_range or check_violation or not_null_violation then
      raise warning 'answer_trial row skipped (%): %', sqlerrm, r;
    end;
  end loop;
  delete from answer_trial where hour < now() - interval '60 days';
end $function$;
revoke execute on function public.log_answer_trial(jsonb) from public, anon, authenticated;
grant execute on function public.log_answer_trial(jsonb) to service_role;
