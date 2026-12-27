-- Made-up shared crossings must not be able to move the published times far (v1.7.1). Anyone who passes the bot check
-- can send visits, so what is sent is weighed, not trusted:
--  1. time has to pass here as well: when "entered" reaches us over 5 minutes late the visit is not counted, long or short
--     (an exit can never be later than now, so nobody can send an hour's wait at once). Nor is a person at both crossings
--     within 15 minutes, or in two places at the same time. Such visits are kept 48 h like the rest, marked rushed
--  2. every wait is held within plausible_wait(): limits that never come from shared data
--  3. shared waits are blended in by the number of people (5: a third, 15: all), "the usual" needs three weeks, and the
--     trip history (journey_samples) has none of the live ones in it
--  4. app_config key crowd = "off" hides all shared data at once; discard_shared(from, to) clears a bad stretch

alter table visits add column rushed boolean not null default false;   -- not counted anywhere

-- the minimum number of people; out of reach while shared data is switched off
create or replace function k_for(p_tier smallint) returns int
language sql stable set search_path = public, pg_temp as $$
  select case when exists (select 1 from app_config where key = 'crowd' and value = '"off"') then 1000000
    else coalesce((select (value->>p_tier::text)::int from app_config where key = 'k_anonymity'), 5) end
$$;

-- the shortest and longest wait believed at each zone around p_at: a third of the typical wait (a minute
-- at a bus stop, where the next bus may just be there) to three times it
-- (or 45 minutes more), longer while the road out of Singapore is slow, and always longer towards Singapore, where no
-- official road time shows a jam. Only official road data and our own table
-- go in, never shared waits, so nobody can push the limits up step by step.
create or replace function plausible_wait(p_at timestamptz) returns table (zone_id text, lo real, hi real)
language sql stable security definer set search_path = public, pg_temp as $$
  with t as (select p_at at time zone 'Asia/Singapore' l),
  f as (select pf.direction, pf.factor from t cross join lateral prior_factors(array[effective_dow(t.l::date)]) pf where pf.hour = extract(hour from t.l)),
  jam as (   -- the slowest moment of the last two hours against the usual: those people are only coming out now
    select x.crossing, least(greatest(max(s.minutes) / nullif(coalesce(
        (select b.minutes from road_baseline b, t where b.route = x.route and b.dow = extract(dow from t.l) and b.hour = extract(hour from t.l)),
        (select min(minutes) from road_samples where route = x.route)), 0), 1), 3) r
    from (values ('causeway', 'bke_woodlands'), ('second_link', 'aye_tuas')) x(crossing, route)
    left join road_samples s on s.route = x.route and s.at > p_at - interval '2 hours' and s.at <= p_at
    group by x.crossing, x.route),
  w as (
    select z.id, z.typical_dwell_min * coalesce(f.factor, 1) m, case z.direction when 'sg_to_jb' then coalesce(jam.r, 1) when 'jb_to_sg' then 2 else 1 end r,
      z.kind like 'stop:%' stop
    from zones z left join f on f.direction = z.direction left join jam on jam.crossing = z.crossing)
  select id, case when stop then 1 else m / 3 end::real, least(greatest(m * r * 3, m * r + 45), 240)::real from w
$$;
revoke all on function plausible_wait(timestamptz) from public, anon, authenticated;
grant execute on function plausible_wait(timestamptz) to service_role;

-- owner only: throw away what was shared between two moments (whole hours), and everything worked out from it
create or replace function discard_shared(p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a timestamptz := date_trunc('hour', p_from); v int; r int; j int;
begin
  if p_from is null or p_to is null or p_to <= p_from then raise exception 'discard_shared: from must be before to'; end if;
  delete from visits where entered_at < p_to and coalesce(exited_at, last_seen_at) >= a;
  get diagnostics v = row_count;
  delete from hourly_rollups where hour >= a and hour < p_to;
  get diagnostics r = row_count;
  delete from bus_departures where departed_at >= a and departed_at < p_to;
  delete from answer_hourly where hour >= a and hour < p_to;     -- what the app showed in those hours, shared waits included
  delete from forecast_hourly where hour >= a and hour < p_to;
  get diagnostics j = row_count;
  perform refresh_baselines();
  perform refresh_zone_live(); perform refresh_stop_live(); perform estimate_journeys();
  return jsonb_build_object('visits', v, 'hours', r, 'shown_hours', j);
end $$;
revoke all on function discard_shared(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function discard_shared(timestamptz, timestamptz) to service_role;

-- switching shared data off or on works at once: "the usual" and the live figures are made again
create or replace function crowd_switched() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform refresh_baselines();
  perform refresh_zone_live(); perform refresh_stop_live(); perform estimate_journeys();
  return null;
end $$;
revoke all on function crowd_switched() from public, anon, authenticated;
create trigger crowd_switched_on after insert on app_config for each row when (new.key = 'crowd') execute function crowd_switched();
create trigger crowd_switched_edit after update on app_config for each row when (new.key = 'crowd') execute function crowd_switched();
create trigger crowd_switched_off after delete on app_config for each row when (old.key = 'crowd') execute function crowd_switched();

-- Supabase's own helper (it only runs as a trigger): nobody needs to call it with the public key
do $$ begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;

-- live figures: no rushed visits, every wait within plausible_wait
create or replace function refresh_zone_live() returns void
language sql security definer set search_path = public as $$
  with t as (select extract(dow from sg_now())::int dow, extract(hour from sg_now())::int hr),
  act as (
    select zone_id, count(*)::int n from (
      select distinct on (anon_id) zone_id from visits   -- a person is in one place: the last one entered
      where not rushed and exited_at is null and last_seen_at > now() - interval '6 minutes' and entered_at > now() - interval '4 hours'
      order by anon_id, entered_at desc, id) v
    group by zone_id),
  dw as (
    select zone_id, count(*)::int n,
      percentile_cont(0.5) within group (order by mins) p50,
      percentile_cont(0.8) within group (order by mins) p80,
      percentile_cont(0.1) within group (order by mins) p10,
      percentile_cont(0.2) within group (order by mins) p20,
      percentile_cont(0.9) within group (order by mins) p90,
      count(distinct floor(extract(epoch from exited_at) / 180))::int windows   -- separate 3-minute exit windows
    from (
      select distinct on (v.zone_id, v.anon_id) v.zone_id, v.exited_at, least(greatest(extract(epoch from v.exited_at - v.entered_at) / 60, pw.lo), pw.hi) mins
      from visits v join plausible_wait(now()) pw on pw.zone_id = v.zone_id   -- one wait per person: the longest, within the limits
      where not v.rushed and v.exited_at > now() - interval '30 minutes'
        and v.exited_at - v.entered_at between interval '20 seconds' and interval '4 hours'   -- impossible values dropped
      order by v.zone_id, v.anon_id, v.exited_at - v.entered_at desc) v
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
    where not v.rushed and v.exit_speed_bucket = 'vehicle' and v.exited_at > now() - interval '20 minutes'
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
      where not v1.rushed and v1.zone_id = b2.stop_id and v1.exit_speed_bucket = 'vehicle'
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
      percentile_cont(0.5) within group (order by mins) p50
    from (
      select distinct on (v.zone_id, v.anon_id) v.zone_id, least(greatest(extract(epoch from v.exited_at - v.entered_at) / 60, pw.lo), pw.hi) mins
      from visits v join plausible_wait(now()) pw on pw.zone_id = v.zone_id
      where not v.rushed and v.exit_speed_bucket = 'vehicle' and v.exited_at > now() - interval '60 minutes'
        and v.exited_at - v.entered_at between interval '20 seconds' and interval '3 hours'
      order by v.zone_id, v.anon_id, v.exited_at - v.entered_at desc) v
    group by zone_id) w on w.zone_id = s.id
  left join lateral (
    select departed_at, route_guess from bus_departures
    where stop_id = s.id and departed_at > now() - interval '3 hours' and n_devices >= ks.k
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
      select zone_id, least(sum(extract(epoch from least(until, h + interval '1 hour') - greatest(entered_at, h))) / 3600, 1) there
      from (   -- no exit (the phone was locked): until it was last seen there, or was somewhere else
        select v.zone_id, v.anon_id, v.entered_at, coalesce(v.exited_at, least(v.last_seen_at, (
          select min(l.entered_at) from visits l where l.anon_id = v.anon_id and l.id <> v.id and l.entered_at >= v.entered_at))) until
        from visits v where not v.rushed and v.entered_at < h + interval '1 hour' and coalesce(v.exited_at, v.last_seen_at) > h) p
      where until > greatest(entered_at, h)
      group by zone_id, anon_id) v
    group by zone_id),
  ex as (
    select zone_id, count(*)::int n,
      percentile_cont(0.5) within group (order by mins) p50,
      percentile_cont(0.8) within group (order by mins) p80
    from (
      select distinct on (v.zone_id, v.anon_id) v.zone_id, least(greatest(extract(epoch from v.exited_at - v.entered_at) / 60, pw.lo), pw.hi) mins
      from visits v join plausible_wait(h + interval '59 minutes') pw on pw.zone_id = v.zone_id   -- one wait per person: the longest, within the limits
      where not v.rushed and v.exited_at >= h and v.exited_at < h + interval '1 hour' and v.exited_at - v.entered_at between interval '20 seconds' and interval '4 hours'
      order by v.zone_id, v.anon_id, v.exited_at - v.entered_at desc) v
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

-- the usual figures
create or replace function refresh_baselines() returns void
language sql security definer set search_path = public as $$
  delete from zone_baseline where true;
  insert into zone_baseline (zone_id, dow, hour, active_p50, dwell_p50, samples)
  select zone_id, extract(dow from hour at time zone 'Asia/Singapore'), extract(hour from hour at time zone 'Asia/Singapore'),
    case when count(*) >= 3 then percentile_cont(0.5) within group (order by active_avg) end,
    -- three different weeks at least: one bad hour, or two, never become "the usual"
    case when count(*) filter (where dwell_p50 is not null and n_exits >= k_for(z.tier)) >= 3
      then percentile_cont(0.5) within group (order by dwell_p50) filter (where dwell_p50 is not null and n_exits >= k_for(z.tier)) end,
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

-- ingest_visits: as in people_minimum, plus the time check, the two crossings and the daily limit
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
  n_day int; v_far boolean;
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

  select count(*) into n_day from visits where anon_id = own;   -- an ID lives 24 hours; visits are kept 48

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
      if n_day >= 60 then   -- far more places than one person passes in a day
        skipped := skipped + 1; continue;
      end if;
      -- the two crossings are 25 km apart: nobody is at both within 15 minutes
      select exists (
        select 1 from places p join visits v on v.anon_id = v_anon
          and v.entered_at < v_at + interval '15 minutes' and coalesce(v.exited_at, v.last_seen_at) > v_at - interval '15 minutes'
        join places q on q.id = v.zone_id
        where p.id = v_zone and (p.kind = 'bridge' or p.kind like 'ciq%') and (q.kind = 'bridge' or q.kind like 'ciq%')
          and p.crossing in ('causeway', 'second_link') and q.crossing in ('causeway', 'second_link') and p.crossing <> q.crossing) into v_far;
      insert into visits (id, anon_id, zone_id, entered_at, last_seen_at, accuracy_bucket, rushed)
      values (v_id, v_anon, v_zone, v_at, v_at, v_acc, v_far or v_at < now() - interval '5 minutes')
      on conflict (id) do nothing;
      if found then n_day := n_day + 1; end if;
    elsif v_op = 'seen' then
      update visits set last_seen_at = greatest(last_seen_at, v_at), accuracy_bucket = coalesce(v_acc, accuracy_bucket)
      where id = v_id and anon_id = v_anon and zone_id = v_zone and exited_at is null;
    else
      update visits set exited_at = greatest(v_at, entered_at), last_seen_at = greatest(last_seen_at, v_at), exit_speed_bucket = v_spd,
        rushed = rushed or exists (   -- nobody is in two places at the same time
          select 1 from visits o where o.anon_id = v_anon and o.id <> v_id and o.exited_at is not null
            and least(o.exited_at, v_at) - greatest(o.entered_at, visits.entered_at) > interval '2 minutes')
      where id = v_id and anon_id = v_anon and zone_id = v_zone and exited_at is null
        and v_at - entered_at < interval '6 hours';
    end if;
    ok := ok + 1;
  end loop;
  return jsonb_build_object('ok', true, 'accepted', ok, 'skipped', skipped);
end $$;

-- estimate_journeys: as in batch_queries, with shared waits blended in instead of replacing the estimate
create or replace function estimate_journeys() returns void
language plpgsql security definer set search_path = public as $$
declare
  v_peak boolean := is_peak(sg_now());
  v_dow int := extract(dow from sg_now());
  v_edow int := effective_dow(sg_now()::date);
  v_hr int := extract(hour from sg_now());
  v_tod text := to_char(sg_now(), 'HH24:MI');
begin
  with legs as (
    select o.id, o.headline, x.i, x.leg->>'t' t, x.leg->>'z' z, x.leg->>'route' route, (x.leg->>'min')::real leg_min,
      case when v_peak then (x.leg->'hw'->>'peak')::real else (x.leg->'hw'->>'off')::real end hwv
    from journey_options o cross join lateral jsonb_array_elements(o.legs) with ordinality x(leg, i)),
  next_bus as (   -- how full the next bus is, per stop code and service
    select distinct on (lta_code, service) lta_code, service, load from bus_load
    where at > now() - interval '5 minutes' order by lta_code, service, at desc, eta_min nulls last),
  volume as (     -- this hour's tap-ins against the stop's median hour (stop_volume_factor)
    select v.lta_code, least(greatest((max(v.tap_in) filter (where v.hour = v_hr))::real
      / nullif(percentile_cont(0.5) within group (order by v.tap_in) filter (where v.tap_in > 0), 0), 0.6), 2.5)::real f
    from stop_volume v join (select lta_code, max(month) as month from stop_volume group by lta_code) lm using (lta_code, month)
    where v.day_type = case when v_edow in (0, 6) then 'weekend' else 'weekday' end
    group by v.lta_code),
  roads as (select x.crossing, road_ratio(x.route) rr from (values ('causeway', 'bke_woodlands'), ('second_link', 'aye_tuas')) x(crossing, route)),
  looked as (     -- every leg with all it needs, each table joined once
    select l.*, sl.level, vo.f vf, nb.load ld, bl.dwell_p50 b_dwell, p.typical_dwell_min,
      case when l.t = 'wait' then sl.typical_wait_min < 180 when l.t in ('ciq', 'bridge') then zl.dwell_p50 < 240 end is true live,
      case when l.t = 'wait' then sl.typical_wait_min else zl.dwell_p50 end live_min,
      case when l.t = 'wait' then sl.n_samples else zl.n_exits end live_n,
      greatest(coalesce(zs.active, 0), case when zs.dwell_p50 is not null then zs.n_exits else 0 end) stop_n,
      coalesce(pf.factor, prior_factor_hand(p.direction, v_edow, v_hr)) factor,
      case when p.direction = 'sg_to_jb' and p.country in ('SG', 'BORDER') and ro.rr > 1.2 then ro.rr end rr,
      case when r.peak_only and not v_peak then 'peak_only'
           when r.first_bus is not null and r.last_bus is not null and not (
             (r.first_bus <= r.last_bus and v_tod between r.first_bus and r.last_bus) or
             (r.first_bus > r.last_bus and (v_tod >= r.first_bus or v_tod <= r.last_bus)) or r.last_bus = '00:00' and v_tod >= r.first_bus)
           then 'not_running' end shut
    from legs l
    left join routes r on l.t = 'wait' and r.id = l.route
    left join stop_live sl on l.t = 'wait' and sl.stop_id = l.z
    left join stops s on l.t = 'wait' and s.id = l.z
    left join zone_live zs on l.t = 'wait' and zs.zone_id = l.z
    left join volume vo on vo.lta_code = s.lta_code
    left join next_bus nb on nb.lta_code = s.lta_code and nb.service = l.route
    left join zone_live zl on l.t in ('ciq', 'bridge') and zl.zone_id = l.z
    left join zone_baseline bl on l.t in ('ciq', 'bridge') and bl.zone_id = l.z and bl.dow = v_dow and bl.hour = v_hr
    left join places p on l.t in ('ciq', 'bridge') and p.id = l.z
    left join prior_factors(array[v_edow]) pf on pf.direction = p.direction and pf.hour = v_hr
    left join roads ro on ro.crossing = case p.crossing when 'causeway' then 'causeway' else 'second_link' end),
  base as (
    select *, case
      when t = 'wait' then (greatest(hwv, 1) / 2)::real
      when t in ('ciq', 'bridge') then coalesce(b_dwell, (coalesce(leg_min, typical_dwell_min, 10) * factor)::real)
      else leg_min end m0,
      -- a busy stop, by the people sharing there: the more of them, the more it adds
      case when t = 'wait' and not live then greatest(hwv, 1) / 2 * case level when 4 then 0.6 when 5 then 1.4 else 0 end * least(stop_n / 15.0, 1) else 0 end busy0
    from looked),
  busier as (     -- a busier-than-usual stop hour means more people ahead of you; a slow road in means a longer checkpoint
    select *, case
      when t = 'wait' and vf > 1.2 then (m0 * (1 + (vf - 1) * 0.5))::real
      when t in ('ciq', 'bridge') and rr is not null then (m0 * least(1 + (rr - 1) * 1.5, 3))::real
      else m0 end m1,
      busy0 * case when vf > 1.2 then 1 + (vf - 1) * 0.5 else 1 end busy
    from base),
  full_bus as (   -- a full next bus means you probably wait for the one after; est and own_src are without shared waits
    select *, case
      when t = 'wait' and ld = 'LSD' then (m1 + greatest(hwv, 1) * 0.8)::real
      when t = 'wait' and ld = 'SDA' then (m1 + greatest(hwv, 1) * 0.2)::real
      else m1 end est,
      case when t = 'wait' then case when vf > 1.2 or ld in ('LSD', 'SDA') then 'benchmark' else 'timetable' end
           when t in ('ciq', 'bridge') then case when rr is not null then 'road' when b_dwell is not null then 'history' else 'estimate' end
           else 'timetable' end own_src
    from busier),
  leg as (        -- shared waits count more the more people they come from: 5 move it a third of the way, 15 all the way (as for the car)
    select id, headline, i, t, z, live, shut, case when live then live_n else 0 end n,
      round(greatest(case when live then est + (live_min - est) * least(live_n / 15.0, 1) else est + busy end, 0)::numeric, 1)::real m,
      case when live then 'live' else own_src end src,
      round(greatest(est, 0)::numeric, 1)::real own, own_src
    from full_bus),
  srcs as (select id, array_agg(src order by i) srcs from (select id, src, min(i) i from leg group by id, src) x group by id),
  opt as (
    select id, headline, sum(m order by i) total, sum(n)::int reports, bool_or(live and t = 'ciq') live_ciq,
      sum(own order by i) own_total, bool_or(own_src in ('history', 'road')) own_known,
      jsonb_agg(jsonb_build_object('t', t, 'z', z, 'm', m, 's', src) order by i) legs,
      (array_agg(shut order by i desc) filter (where shut is not null))[1] unavailable,
      (array_agg(jsonb_build_object('t', t, 'z', z, 'm', round(m)) order by m desc, i) filter (where t in ('ciq', 'wait')))[1] worst
    from leg group by id, headline),
  calc as (select o.*, s.srcs, o.unavailable is null and o.total between 5 and 600 ok from opt o join srcs s using (id)),
  saved as (
    insert into journey_live as jl (option_id, computed_at, total_min, legs, confidence, reports, sources, reason)
    select id, now(), case when ok then round(total::numeric) end, legs,
      case when reports >= 15 and live_ciq then 'high' when reports >= 5 or 'history' = any (srcs) or 'road' = any (srcs) then 'medium' else 'low' end,
      reports, srcs, case when unavailable is not null then jsonb_build_object('t', unavailable) else worst end
    from calc
    on conflict (option_id) do update set computed_at = excluded.computed_at, total_min = excluded.total_min, legs = excluded.legs,
      confidence = excluded.confidence, reports = excluded.reports, sources = excluded.sources, reason = excluded.reason)
  insert into journey_samples (journey, at, total_min)   -- the trip history, without the live shared waits
  select headline, date_trunc('minute', now()), round(own_total::numeric, 1) from calc
  where headline is not null and unavailable is null and own_total between 5 and 600 and own_known
  on conflict do nothing;
end $$;
