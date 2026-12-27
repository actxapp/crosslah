-- v1.7.0: the Plan tab (docs/superpowers/specs/2026-12-27-plan-tab-design.md).
--  * day_kinds(): the four kinds of day, the same rule as apps/web/src/lib/daykind.ts.
--  * app_config skip_days: days that were not normal for a reason of their own, left out of these usual figures.
--  * forecast_hourly: once an hour (minute 31, workers/edge/src/answers.ts forecastRows) the time the app shows for each trip
--    and way of travelling, the usual, and the forecast 1, 2 and 3 hours ahead. No TomTom. answer_hourly is not touched: it
--    stays on LTA data alone, for the dashboard's score.
--  * build_histories() publishes the road levels and the shown times per kind of day. The old fields stay for app versions
--    still open on phones.

insert into app_config (key, value) values ('skip_days', '["2026-12-26"]') on conflict (key) do nothing;

create table public.forecast_hourly (
  trip text not null check (trip in ('causeway_sg_to_jb', 'causeway_jb_to_sg', 'second_link_sg_to_jb', 'second_link_jb_to_sg')),
  mode text not null check (mode in ('car', 'moto', 'bus', 'walk')),
  hour timestamptz not null check (hour = date_trunc('hour', hour)),
  minutes real not null check (minutes between 1 and 600),
  usual real check (usual between 1 and 600),
  f1 real check (f1 between 1 and 600), f2 real check (f2 between 1 and 600), f3 real check (f3 between 1 and 600),
  primary key (trip, mode, hour)
);
comment on table public.forecast_hourly is 'v1.7.0: hourly, what the app showed, the usual, and the forecast 1-3 hours ahead. Kept 120 days.';
alter table public.forecast_hourly enable row level security;
revoke all on public.forecast_hourly from anon, authenticated;
create index forecast_hourly_hour on public.forecast_hourly (hour);

create function public.log_forecasts(p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r jsonb;
begin
  for r in select * from jsonb_array_elements(coalesce(p, '[]')) loop   -- 14 rows an hour
    begin -- one bad row is skipped, not the whole run
      insert into forecast_hourly (trip, mode, hour, minutes, usual, f1, f2, f3)
      values (r->>'trip', r->>'mode', (r->>'hour')::timestamptz, (r->>'minutes')::real, (r->>'usual')::real,
              (r->>'f1')::real, (r->>'f2')::real, (r->>'f3')::real)
      on conflict (trip, mode, hour) do update set minutes = excluded.minutes, usual = excluded.usual,
        f1 = excluded.f1, f2 = excluded.f2, f3 = excluded.f3;
    exception when invalid_datetime_format or datetime_field_overflow or invalid_text_representation
              or numeric_value_out_of_range or check_violation or not_null_violation then
      raise warning 'forecast_hourly row skipped (%): %', sqlerrm, r;
    end;
  end loop;
  delete from forecast_hourly where hour < now() - interval '120 days';
end $$;

/* 0 workday, 1 before days off, 2 day off, 3 last day off: is the day off, and is the next one? Off = a weekend day, or a
   public holiday in Singapore or Johor. skip: left out of the usual figures. */
create function public.day_kinds(p_days date[]) returns table (d date, kind int, skip boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  with hol as (select (x->>'date')::date hd from app_config c, jsonb_array_elements(c.value->'public') x where c.key = 'holidays'),
  sk as (select case when pg_input_is_valid(x, 'date') then x::date end sd from app_config c, jsonb_array_elements_text(c.value) x where c.key = 'skip_days' and jsonb_typeof(c.value) = 'array'),
  o as (
    select u.day, extract(dow from u.day) in (0, 6) or exists (select 1 from hol where hd = u.day) off0,
      extract(dow from u.day + 1) in (0, 6) or exists (select 1 from hol where hd = u.day + 1) off1
    from (select distinct x.day from unnest(p_days) x(day)) u)
  select o.day, case when off0 then case when off1 then 2 else 3 end when off1 then 1 else 0 end, exists (select 1 from sk where sd = o.day) from o
$$;

/* per trip: how many whole days of each kind are kept (12 hours or more; the first and last date), and per kind and hour
   with 3+ days the usual level of the three road parts. Today is not in it. */
create function public.road_kind_usuals(p_trips text[]) returns table (trip text, doc jsonb)
language sql stable security definer set search_path = public, pg_temp as $$
with r as (
  select a.trip, (a.at at time zone 'Asia/Singapore') sg, nullif(a.parts[1], 'NaN'::real) p1, nullif(a.parts[3], 'NaN'::real) p3, nullif(a.parts[4], 'NaN'::real) p4
  from admin_road_reads a where a.trip = any (p_trips) and a.at > now() - interval '15 weeks' and a.at <= now()),
h as (
  select r.trip, sg::date d, extract(hour from sg)::int hr, avg(p1) p1, avg(p3) p3, avg(p4) p4
  from r where sg::date < sg_now()::date group by 1, 2, 3),
k as (select x.kind, h.* from h join day_kinds(array(select distinct h.d from h)) x on x.d = h.d where not x.skip),
days as (
  select q.trip, q.kind, count(*) n, min(q.d) a, max(q.d) b from (select k.trip, k.kind, k.d from k group by 1, 2, 3 having count(*) >= 12) q group by 1, 2),
cells as (
  select k.trip, k.kind, k.hr, count(*) n, avg(p1) p1, avg(p3) p3, avg(p4) p4 from k group by 1, 2, 3 having count(*) >= 3)
select t.trip, jsonb_build_object(
  'days', coalesce((select jsonb_object_agg((array['work', 'eve', 'off', 'last'])[y.kind + 1], jsonb_build_array(y.n, y.a, y.b)) from days y where y.trip = t.trip), '{}'),
  'cells', coalesce((select jsonb_agg(jsonb_build_array(c.kind, c.hr, road_level(c.p1), road_level(c.p3), road_level(c.p4), c.n) order by c.kind, c.hr) from cells c where c.trip = t.trip), '[]'))
from (select distinct k.trip from k) t
$$;

/* per trip and way of travelling: the average time shown per kind of day and hour, 3+ days. Today is not in it. */
create function public.shown_kind_usuals(p_trips text[]) returns table (trip text, doc jsonb)
language sql stable security definer set search_path = public, pg_temp as $$
with s as (
  select f.trip, f.mode, (f.hour at time zone 'Asia/Singapore') sg, f.minutes from forecast_hourly f
  where f.trip = any (p_trips) and f.hour < sg_now()::date::timestamp at time zone 'Asia/Singapore'),
c as (
  select s.trip, s.mode, x.kind, extract(hour from s.sg)::int hr, count(*) n, avg(s.minutes) m
  from s join day_kinds(array(select distinct s.sg::date from s)) x on x.d = s.sg::date where not x.skip
  group by 1, 2, 3, 4 having count(*) >= 3)
select y.trip, jsonb_object_agg(y.mode, y.a) from (
  select c.trip, c.mode, jsonb_agg(jsonb_build_array(c.kind, c.hr, round(c.m::numeric, 1), c.n) order by c.kind, c.hr) a from c group by 1, 2) y
group by y.trip
$$;

/* how far out, in minutes on average, 1 to 3 hours ahead: the forecast, "same as now", and the usual */
create function public.forecast_scores(p_days int default 14)
returns table (mode text, ahead int, n bigint, forecast numeric, same_as_now numeric, usual numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  select a.mode, k.h, count(*), round(avg(abs(k.f - b.minutes))::numeric, 1), round(avg(abs(a.minutes - b.minutes))::numeric, 1),
    round(avg(abs(b.usual - b.minutes))::numeric, 1)
  from forecast_hourly a cross join lateral (values (1, a.f1), (2, a.f2), (3, a.f3)) k(h, f)
  join forecast_hourly b on b.trip = a.trip and b.mode = a.mode and b.hour = a.hour + k.h * interval '1 hour'
  where a.hour > now() - p_days * interval '1 day' and k.f is not null and b.usual is not null
  group by a.mode, k.h order by a.mode, k.h
$$;

-- build_histories as in 20261230090000_people_minimum.sql, with kinds, shown and usual_kinds added
create or replace function public.build_histories(p_journeys text[]) returns table (journey text, doc text)
language sql stable security definer set search_path = public as $$
  with trips as (select distinct x.j from unnest(p_journeys) x(j) where x.j <> 'typical'),
  o as (select t.j, jo.id, jo.legs from trips t left join journey_options jo on jo.headline = t.j),
  ciqs as (select distinct o.j, l->>'z' z from o cross join lateral jsonb_array_elements(o.legs) l where l->>'t' = 'ciq'),
  total as (
    select h.journey j, jsonb_agg(jsonb_build_array(extract(epoch from h.hour)::bigint, h.total_p50) order by h.hour) a
    from journey_hourly h where h.journey in (select j from trips) and h.hour > now() - interval '7 days' group by h.journey),
  typical as (
    select tt.journey j, jsonb_agg(jsonb_build_array(tt.dow, tt.hour, round(tt.minutes::numeric), case when tt.estimate then 1 else 0 end) order by tt.dow, tt.hour) a
    from typical_totals(array(select j from trips), array[0, 1, 2, 3, 4, 5, 6]) tt where tt.minutes is not null group by tt.journey),
  ciq_past as (
    select r.zone_id z, jsonb_agg(jsonb_build_array(extract(epoch from r.hour)::bigint, r.active_avg,
        case when r.n_exits >= k_for(p.tier) then r.dwell_p50 end) order by r.hour) a
    from hourly_rollups r join places p on p.id = r.zone_id where r.zone_id in (select z from ciqs) and r.hour > now() - interval '7 days' group by r.zone_id),
  ciq_week as (   -- typical_ciq for all 168 hours
    select p.id z, jsonb_agg(jsonb_build_array(pf.dow, pf.hour,
        round(coalesce(b.dwell_p50, coalesce(p.typical_dwell_min, 10) * pf.factor)::real::numeric), case when b.dwell_p50 is null then 1 else 0 end) order by pf.dow, pf.hour) a
    from places p join prior_factors(array[0, 1, 2, 3, 4, 5, 6]) pf on pf.direction = p.direction
    left join zone_baseline b on b.zone_id = p.id and b.dow = pf.dow and b.hour = pf.hour
    where p.id in (select z from ciqs) group by p.id),
  ciq as (
    select c.j, jsonb_object_agg(c.z, coalesce(h.a, '[]')) past, jsonb_object_agg(c.z, w.a) week
    from ciqs c left join ciq_past h on h.z = c.z left join ciq_week w on w.z = c.z group by c.j),
  past as (
    select x.trip j, jsonb_object_agg(x.mode, x.pts) a from (
      select a.trip, a.mode, jsonb_agg(jsonb_build_array(extract(epoch from a.hour)::bigint, round(a.minutes::numeric)) order by a.hour) pts
      from answer_hourly a where a.trip in (select j from trips) and a.hour > now() - interval '22 days' group by a.trip, a.mode) x group by x.trip),
  -- usual road levels per weekday and hour, only while the switch is on
  sw as (select coalesce((select value from app_config where key = 'road_parts') = '"on"'::jsonb, false) is_on),
  roads as (select u.trip j, u.doc a from road_parts_usuals(case when (select is_on from sw) then array(select j from trips) end) u),
  -- v1.7.0: per kind of day, and what the app showed each hour
  kinds as (select u.trip j, u.doc a from road_kind_usuals(case when (select is_on from sw) then array(select j from trips) end) u),
  shown as (
    select x.trip j, jsonb_object_agg(x.mode, x.pts) a from (
      select f.trip, f.mode, jsonb_agg(jsonb_build_array(extract(epoch from f.hour)::bigint, round(f.minutes::numeric)) order by f.hour) pts
      from forecast_hourly f where f.trip in (select j from trips) and f.hour >= (sg_now()::date - 7)::timestamp at time zone 'Asia/Singapore'
      group by f.trip, f.mode) x group by x.trip),
  own as (select u.trip j, u.doc a from shown_kind_usuals(array(select j from trips)) u)
  select o.j, jsonb_build_object(
      'journey', o.j, 'generated_at', now(), 'option', o.id,
      'total', coalesce(total.a, '[]'), 'typical', coalesce(typical.a, '[]'),
      'ciq', coalesce(ciq.past, '{}'), 'ciq_typical', coalesce(ciq.week, '{}'), 'past', coalesce(past.a, '{}'),
      'roads', case when (select is_on from sw) and o.j in ('causeway_sg_to_jb', 'causeway_jb_to_sg', 'second_link_sg_to_jb', 'second_link_jb_to_sg')
                    then coalesce(roads.a, '[]') end,
      'kinds', kinds.a, 'shown', coalesce(shown.a, '{}'), 'usual_kinds', coalesce(own.a, '{}'))::text
  from o left join total using (j) left join typical using (j) left join ciq using (j) left join past using (j) left join roads using (j)
    left join kinds using (j) left join shown using (j) left join own using (j)
  union all
  select 'typical', jsonb_build_object('generated_at', now(), 'levels', (
      select coalesce(jsonb_object_agg(zone_id, lvl), '{}') from (
        select b.zone_id, level_of((b.active_p50 / nullif(avg(b2.active_p50), 0))::real) lvl
        from zone_baseline b join zone_baseline b2 on b2.zone_id = b.zone_id
        where b.dow = extract(dow from sg_now()) and b.hour = extract(hour from sg_now())
        group by b.zone_id, b.active_p50) x where lvl is not null))::text
  where 'typical' = any (p_journeys)
$$;

revoke all on function public.log_forecasts(jsonb), public.day_kinds(date[]), public.road_kind_usuals(text[]),
  public.shown_kind_usuals(text[]), public.forecast_scores(int) from public, anon, authenticated;
grant execute on function public.log_forecasts(jsonb), public.day_kinds(date[]), public.road_kind_usuals(text[]),
  public.shown_kind_usuals(text[]), public.forecast_scores(int) to service_role;
