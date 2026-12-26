-- "Shown only when at least 5 people contributed" (Privacy Notice), kept everywhere (v1.6.12):
--  - people are counted, not visits: one phone that comes and goes is one person, with one wait (its longest)
--  - the hourly totals are kept only for hours with at least 5 people, and their waits only from at least 5 waits
--  - a bus departure and its route each need 5 people, and the time is to the minute
--  - a sharing session may send one anonymous ID only, so one bot check is one person
-- k_for(tier) is that minimum: app_config key k_anonymity, 5 when unset.

-- which ID a session sends, as sha256(token : ID). The token is never stored, so this cannot be traced back to an ID here.
alter table sessions add column anon_hash text;

create or replace function refresh_zone_live() returns void
language sql security definer set search_path = public as $$
  with t as (select extract(dow from sg_now())::int dow, extract(hour from sg_now())::int hr),
  act as (
    select zone_id, count(distinct anon_id)::int n from visits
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
    from (
      select distinct on (zone_id, anon_id) zone_id, entered_at, exited_at from visits   -- one wait per person: the longest
      where exited_at > now() - interval '30 minutes'
        and exited_at - entered_at between interval '20 seconds' and interval '4 hours'   -- impossible values dropped
      order by zone_id, anon_id, exited_at - entered_at desc) v
    group by zone_id),
  ks as (select x.tier, k_for(x.tier) k from (select distinct tier from zones) x),
  calc as (
    select z.id, z.tier, z.typical_dwell_min, ks.k, coalesce(a.n, 0) n_act, coalesce(d.n, 0) n_ex, d.p50, d.p80, d.p10, d.p20, d.p90, d.windows,
           b.active_p50, b.dwell_p50 b_dwell
    from zones z cross join t join ks on ks.tier = z.tier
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

create or replace function refresh_stop_live() returns void
language plpgsql security definer set search_path = public as $$
begin
  -- several waiting devices leaving at vehicle speed within ~60 s => a bus left
  with ex as (
    select v.zone_id stop_id, v.anon_id, v.exited_at,
      case when lag(v.exited_at) over w is null or v.exited_at - lag(v.exited_at) over w > interval '60 seconds' then 1 else 0 end brk
    from visits v join stops s on s.id = v.zone_id
    where v.exit_speed_bucket = 'vehicle' and v.exited_at > now() - interval '20 minutes'
      and v.exited_at - v.entered_at > interval '30 seconds'
    window w as (partition by v.zone_id order by v.exited_at)),
  g as (select *, sum(brk) over (partition by stop_id order by exited_at) grp from ex),
  cl as (select g.stop_id, min(g.exited_at) dep, count(distinct g.anon_id)::int n from g join stops s on s.id = g.stop_id
         group by g.stop_id, g.grp, s.tier having count(distinct g.anon_id) >= k_for(s.tier))
  insert into bus_departures (stop_id, departed_at, n_devices)
  select stop_id, dep, n from cl c
  where not exists (select 1 from bus_departures b where b.stop_id = c.stop_id and abs(extract(epoch from b.departed_at - c.dep)) < 90)
  on conflict do nothing;

  -- guess the route from the next zone those people reach (again at least 5 of them)
  update bus_departures b set route_guess = x.route
  from (
    select b2.id, (
      select string_agg(distinct p.route_id, '/' order by p.route_id)
      from route_patterns p
      where exists (
        select 1 from jsonb_array_elements(p.calls) with ordinality c1(c, i)
        join jsonb_array_elements(p.calls) with ordinality c2(c, j) on c2.j > c1.i
        where c1.c->>'z' = b2.stop_id and c2.c->>'z' = nz.zone_id)) route
    from bus_departures b2
    cross join lateral (
      select v2.zone_id, count(distinct v1.anon_id) n
      from visits v1
      join lateral (
        select zone_id from visits v
        where v.anon_id = v1.anon_id and v.entered_at > v1.exited_at and v.entered_at < v1.exited_at + interval '40 minutes'
        order by v.entered_at limit 1) v2 on true
      where v1.zone_id = b2.stop_id and v1.exit_speed_bucket = 'vehicle'
        and v1.exited_at between b2.departed_at - interval '5 seconds' and b2.departed_at + interval '70 seconds'
      group by v2.zone_id
      having count(distinct v1.anon_id) >= (select k_for(s.tier) from stops s where s.id = b2.stop_id)
      order by n desc limit 1) nz
    where b2.route_guess is null and b2.departed_at > now() - interval '60 minutes'
  ) x
  where b.id = x.id and x.route is not null;

  with ks as (select x.tier, k_for(x.tier) k from (select distinct tier from stops) x)
  insert into stop_live as sl (stop_id, computed_at, waiting, level, typical_wait_min, n_samples, last_departure_at, last_departure_route, suppressed)
  select s.id, now(), zl.active, zl.level,
    case when coalesce(w.n, 0) >= ks.k then round(w.p50::numeric, 1) end,
    coalesce(w.n, 0), date_trunc('minute', d.departed_at), d.route_guess,
    coalesce(zl.suppressed, true) and coalesce(w.n, 0) < ks.k
  from stops s join ks on ks.tier = s.tier
  left join zone_live zl on zl.zone_id = s.id
  left join (
    select zone_id, count(*)::int n,
      percentile_cont(0.5) within group (order by extract(epoch from exited_at - entered_at) / 60) p50
    from (
      select distinct on (zone_id, anon_id) zone_id, entered_at, exited_at from visits
      where exit_speed_bucket = 'vehicle' and exited_at > now() - interval '60 minutes'
        and exited_at - entered_at between interval '20 seconds' and interval '3 hours'
      order by zone_id, anon_id, exited_at - entered_at desc) v
    group by zone_id) w on w.zone_id = s.id
  left join lateral (
    select departed_at, route_guess from bus_departures
    where stop_id = s.id and departed_at > now() - interval '3 hours'
    order by departed_at desc limit 1) d on true
  on conflict (stop_id) do update set
    computed_at = excluded.computed_at, waiting = excluded.waiting, level = excluded.level,
    typical_wait_min = excluded.typical_wait_min, n_samples = excluded.n_samples,
    last_departure_at = excluded.last_departure_at, last_departure_route = excluded.last_departure_route,
    suppressed = excluded.suppressed;
end $$;

create or replace function rollup_hour(h timestamptz default date_trunc('hour', now()) - interval '1 hour') returns void
language sql security definer set search_path = public as $$
  with occ as (
    select zone_id, sum(there) active_avg, count(*)::int n
    from (   -- each person's part of the hour, at most the whole of it
      select zone_id, least(sum(extract(epoch from least(coalesce(exited_at, last_seen_at), h + interval '1 hour') - greatest(entered_at, h))) / 3600, 1) there
      from visits
      where entered_at < h + interval '1 hour' and coalesce(exited_at, last_seen_at) > h
      group by zone_id, anon_id) v
    group by zone_id),
  ex as (
    select zone_id, count(*)::int n,
      percentile_cont(0.5) within group (order by extract(epoch from exited_at - entered_at) / 60) p50,
      percentile_cont(0.8) within group (order by extract(epoch from exited_at - entered_at) / 60) p80
    from (
      select distinct on (zone_id, anon_id) zone_id, entered_at, exited_at from visits   -- one wait per person: the longest
      where exited_at >= h and exited_at < h + interval '1 hour' and exited_at - entered_at between interval '20 seconds' and interval '4 hours'
      order by zone_id, anon_id, exited_at - entered_at desc) v
    group by zone_id)
  insert into hourly_rollups (zone_id, hour, active_avg, dwell_p50, dwell_p80, n_exits)
  select o.zone_id, h, round(o.active_avg::numeric, 2),
         case when e.n >= k_for(z.tier) then round(e.p50::numeric, 1) end,
         case when e.n >= k_for(z.tier) then round(e.p80::numeric, 1) end,
         case when e.n >= k_for(z.tier) then e.n else 0 end
  from occ o join zones z on z.id = o.zone_id left join ex e on e.zone_id = o.zone_id
  where o.n >= k_for(z.tier)
  on conflict (zone_id, hour) do update set active_avg = excluded.active_avg, dwell_p50 = excluded.dwell_p50,
    dwell_p80 = excluded.dwell_p80, n_exits = excluded.n_exits;

  insert into journey_hourly (journey, hour, total_p50)
  select journey, h, round((percentile_cont(0.5) within group (order by total_min))::numeric, 1)
  from journey_samples where at >= h and at < h + interval '1 hour'
  group by journey
  on conflict (journey, hour) do update set total_p50 = excluded.total_p50;

  insert into road_hourly (route, hour, minutes)
  select route, h, round((percentile_cont(0.5) within group (order by minutes))::numeric, 1)
  from road_samples where at >= h and at < h + interval '1 hour'
  group by route
  on conflict (route, hour) do update set minutes = excluded.minutes;
$$;

create or replace function refresh_baselines() returns void
language sql security definer set search_path = public as $$
  delete from zone_baseline where true;
  insert into zone_baseline (zone_id, dow, hour, active_p50, dwell_p50, samples)
  select zone_id, extract(dow from hour at time zone 'Asia/Singapore'), extract(hour from hour at time zone 'Asia/Singapore'),
    percentile_cont(0.5) within group (order by active_avg),
    percentile_cont(0.5) within group (order by dwell_p50) filter (where dwell_p50 is not null and n_exits >= k_for(z.tier)),
    count(*)
  from hourly_rollups r join zones z on z.id = r.zone_id where hour > now() - interval '8 weeks'
  group by 1, 2, 3;
  delete from journey_baseline where true;
  insert into journey_baseline (journey, dow, hour, total_p50)
  select journey, extract(dow from hour at time zone 'Asia/Singapore'), extract(hour from hour at time zone 'Asia/Singapore'),
    percentile_cont(0.5) within group (order by total_p50)
  from journey_hourly where hour > now() - interval '8 weeks'
  group by 1, 2, 3;
  delete from road_baseline where true;
  insert into road_baseline (route, dow, hour, minutes)
  select route, extract(dow from hour at time zone 'Asia/Singapore'), extract(hour from hour at time zone 'Asia/Singapore'),
    percentile_cont(0.5) within group (order by minutes)
  from road_hourly where hour > now() - interval '8 weeks'
  group by 1, 2, 3;
$$;

-- build_histories as in batch_queries, with the minimum checked once more before publishing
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
  roads as (select u.trip j, u.doc a from road_parts_usuals(case when (select is_on from sw) then array(select j from trips) end) u)
  select o.j, jsonb_build_object(
      'journey', o.j, 'generated_at', now(), 'option', o.id,
      'total', coalesce(total.a, '[]'), 'typical', coalesce(typical.a, '[]'),
      'ciq', coalesce(ciq.past, '{}'), 'ciq_typical', coalesce(ciq.week, '{}'), 'past', coalesce(past.a, '{}'),
      'roads', case when (select is_on from sw) and o.j in ('causeway_sg_to_jb', 'causeway_jb_to_sg', 'second_link_sg_to_jb', 'second_link_jb_to_sg')
                    then coalesce(roads.a, '[]') end)::text
  from o left join total using (j) left join typical using (j) left join ciq using (j) left join past using (j) left join roads using (j)
  union all
  select 'typical', jsonb_build_object('generated_at', now(), 'levels', (
      select coalesce(jsonb_object_agg(zone_id, lvl), '{}') from (
        select b.zone_id, level_of((b.active_p50 / nullif(avg(b2.active_p50), 0))::real) lvl
        from zone_baseline b join zone_baseline b2 on b2.zone_id = b.zone_id
        where b.dow = extract(dow from sg_now()) and b.hour = extract(hour from sg_now())
        group by b.zone_id, b.active_p50) x where lvl is not null))::text
  where 'typical' = any (p_journeys)
$$;

-- ingest_visits as in batch_queries, for one anonymous ID per session
create or replace function ingest_visits(session_token text, batch jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  h text;
  s sessions%rowtype;
  e jsonb;
  ok int := 0;
  skipped int := 0;
  v_id uuid; v_anon uuid; v_zone text; v_op text; v_at timestamptz; v_spd text; v_acc smallint;
  retired uuid[]; known text[];
  own uuid;   -- the one anonymous ID this session may send
  allowed constant text[] := array['id', 'anon', 'zone', 'op', 'at', 'spd', 'acc'];
begin
  if session_token is null or length(session_token) not between 32 and 128 then
    raise exception 'invalid session' using errcode = '28000';
  end if;
  h := encode(sha256(convert_to(session_token, 'UTF8')), 'hex');
  select * into s from sessions where token_hash = h for update;
  if not found or s.expires_at < now() then
    raise exception 'invalid session' using errcode = '28000';
  end if;

  if s.window_start < now() - interval '10 minutes' then
    update sessions set window_start = now(), window_calls = 1 where token_hash = h;
  elsif s.window_calls >= 30 then
    return jsonb_build_object('ok', false, 'error', 'rate_limited', 'retry_after_s',
      ceil(extract(epoch from s.window_start + interval '10 minutes' - now())));
  else
    update sessions set window_calls = window_calls + 1 where token_hash = h;
  end if;

  if jsonb_typeof(batch) <> 'array' or jsonb_array_length(batch) = 0 or jsonb_array_length(batch) > 50 then
    return jsonb_build_object('ok', false, 'error', 'bad_batch_size');
  end if;
  if exists (
    select 1 from jsonb_array_elements(batch) x
    where jsonb_typeof(x) <> 'object'
       or exists (select 1 from jsonb_object_keys(x) k where k <> all (allowed))
  ) then
    return jsonb_build_object('ok', false, 'error', 'unexpected_fields');
  end if;

  select array(select r.anon_id from retired_ids r where r.anon_id in (
    select case when pg_input_is_valid(x->>'anon', 'uuid') then (x->>'anon')::uuid end from jsonb_array_elements(batch) x)) into retired;
  select array(select id from places where id in (select x->>'zone' from jsonb_array_elements(batch) x)
               union all select id from stops where id in (select x->>'zone' from jsonb_array_elements(batch) x)) into known;

  select a into own from (
    select case when pg_input_is_valid(x->>'anon', 'uuid') then (x->>'anon')::uuid end a, i from jsonb_array_elements(batch) with ordinality q(x, i)) c
  where a is not null and (s.anon_hash is null or s.anon_hash = encode(sha256(convert_to(session_token || ':' || a::text, 'UTF8')), 'hex'))
  order by i limit 1;
  if s.anon_hash is null then
    update sessions set anon_hash = encode(sha256(convert_to(session_token || ':' || own::text, 'UTF8')), 'hex') where token_hash = h and own is not null;
  elsif own is null then   -- only other IDs in here: the app asks for a new session, as when one has expired
    raise exception 'invalid session' using errcode = '28000';
  end if;

  for e in select * from jsonb_array_elements(batch) loop
    begin
      v_id := (e->>'id')::uuid;
      v_anon := (e->>'anon')::uuid;
      v_zone := e->>'zone';
      v_op := e->>'op';
      v_at := to_timestamp((e->>'at')::double precision / 1000);
      v_spd := coalesce(e->>'spd', 'unknown');
      v_acc := (e->>'acc')::smallint;
    exception when others then
      skipped := skipped + 1; continue;
    end;
    if v_id is null or v_anon is null or v_op is null or v_at is null or v_zone is null or v_op not in ('enter', 'seen', 'exit')
       or v_at < now() - interval '6 hours' or v_at > now() + interval '2 minutes'
       or v_spd not in ('walking', 'vehicle', 'unknown')
       or (v_acc is not null and v_acc not between 0 and 3)
       or v_anon is distinct from own or v_anon = any (retired) or v_zone <> all (known) then
      skipped := skipped + 1; continue;
    end if;

    if v_op = 'enter' then
      insert into visits (id, anon_id, zone_id, entered_at, last_seen_at, accuracy_bucket)
      values (v_id, v_anon, v_zone, v_at, v_at, v_acc)
      on conflict (id) do nothing;
    elsif v_op = 'seen' then
      update visits set last_seen_at = greatest(last_seen_at, v_at), accuracy_bucket = coalesce(v_acc, accuracy_bucket)
      where id = v_id and anon_id = v_anon and zone_id = v_zone and exited_at is null;
    else
      update visits set exited_at = greatest(v_at, entered_at), last_seen_at = greatest(last_seen_at, v_at), exit_speed_bucket = v_spd
      where id = v_id and anon_id = v_anon and zone_id = v_zone and exited_at is null
        and v_at - entered_at < interval '6 hours';
    end if;
    ok := ok + 1;
  end loop;
  return jsonb_build_object('ok', true, 'accepted', ok, 'skipped', skipped);
end $$;

-- the hours and departures kept so far from fewer than 5 people, and the usual figures made from them
delete from hourly_rollups r using zones z where z.id = r.zone_id and r.n_exits < k_for(z.tier);
delete from bus_departures where n_devices < 5;
select refresh_baselines();
