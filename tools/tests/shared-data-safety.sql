-- Made-up shared crossings (v1.7.1): what a handful of fake "people" can and cannot do to the published times.
-- Run inside a transaction that is rolled back. Any broken promise raises an exception.
do $$
declare
  z text := 'my_bsi_arr';        -- a checkpoint on the bus trip SG -> JB
  other text := 'my_ksab_arr';   -- the same at the other crossing, 25 km away
  st text := 'st_kranji_mrt';    -- a bus stop
  keep uuid[]; was jsonb;
  trip text; r record; b record; n int; i int; g int;
  tok text; a uuid; vid uuid; before real; after5 real; after15 real; est real;
  ms bigint := (extract(epoch from now()) * 1000)::bigint;
  h timestamptz := date_trunc('hour', now()) - interval '2 hours';
begin
  select o.headline into strict trip from journey_options o cross join lateral jsonb_array_elements(o.legs) l
    where o.headline is not null and l->>'t' = 'ciq' and l->>'z' = z limit 1;
  delete from visits; delete from hourly_rollups; delete from zone_baseline; delete from zone_live; delete from stop_live;

  -- ---------- 1. a wait has to take time: enter and exit sent together do not count ----------
  for i in 1..6 loop
    tok := rpad('fake' || i, 43, 'x'); a := gen_random_uuid(); vid := gen_random_uuid();
    perform create_session(encode(sha256(convert_to(tok, 'UTF8')), 'hex'), 1);
    perform ingest_visits(tok, jsonb_build_array(
      jsonb_build_object('id', vid, 'anon', a, 'zone', z, 'op', 'enter', 'at', ms - 90 * 60000),
      jsonb_build_object('id', vid, 'anon', a, 'zone', z, 'op', 'exit', 'at', ms - 60000 * 2, 'spd', 'walking')));
  end loop;
  select count(*) into n from visits where rushed; if n <> 6 then raise exception '1: % of 6 instant 88-minute waits marked', n; end if;
  perform refresh_zone_live();
  select * into r from zone_live where zone_id = z;
  if r.dwell_p50 is not null or r.n_exits <> 0 then raise exception '1: instant waits published: % min', r.dwell_p50; end if;
  update visits set entered_at = entered_at - interval '2 hours', exited_at = exited_at - interval '2 hours', last_seen_at = last_seen_at - interval '2 hours';
  perform rollup_hour(date_trunc('hour', (select max(exited_at) from visits)));
  if exists (select 1 from hourly_rollups where dwell_p50 is not null) then raise exception '1: instant waits kept in the hourly history'; end if;

  -- an honest phone: enter sent at once, exit 40 minutes later; and nothing sent late, long or short (keeping only the short ones would pull the time down)
  delete from visits; delete from hourly_rollups;
  tok := rpad('honest', 43, 'x'); a := gen_random_uuid(); vid := gen_random_uuid();
  perform create_session(encode(sha256(convert_to(tok, 'UTF8')), 'hex'), 1);
  perform ingest_visits(tok, jsonb_build_array(jsonb_build_object('id', vid, 'anon', a, 'zone', z, 'op', 'enter', 'at', ms - 60000)));
  update visits set entered_at = entered_at - interval '40 minutes' where id = vid;   -- 40 minutes pass
  perform ingest_visits(tok, jsonb_build_array(jsonb_build_object('id', vid, 'anon', a, 'zone', z, 'op', 'exit', 'at', ms - 60000, 'spd', 'walking')));
  if (select rushed from visits where id = vid) then raise exception '1: an honest wait was thrown out'; end if;
  vid := gen_random_uuid();
  perform ingest_visits(tok, jsonb_build_array(
    jsonb_build_object('id', vid, 'anon', a, 'zone', z, 'op', 'enter', 'at', ms - 12 * 60000), jsonb_build_object('id', vid, 'anon', a, 'zone', z, 'op', 'exit', 'at', ms - 3 * 60000)));
  if not (select rushed from visits where id = vid) then raise exception '1: a 9-minute wait sent late counts'; end if;
  delete from visits where id = vid;

  -- ---------- 2. one person cannot be at both crossings ----------
  vid := gen_random_uuid();
  perform ingest_visits(tok, jsonb_build_array(jsonb_build_object('id', vid, 'anon', a, 'zone', other, 'op', 'enter', 'at', ms - 2 * 60000)));
  if not (select rushed from visits where id = vid) then raise exception '2: at the Second Link 1 minute after the Causeway'; end if;
  -- ... and does not send hundreds of visits
  for i in 1..3 loop
    update sessions set window_calls = 0;
    perform ingest_visits(tok, (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'anon', a, 'zone', z, 'op', 'enter', 'at', ms - g0 * 1000)) from generate_series(1, 50) g0));
  end loop;
  select count(*) into n from visits where anon_id = a; if n <> 60 then raise exception '2: % visits from one person', n; end if;

  -- ... and is in one place at a time: entered everywhere, seen in the last place only, and one wait counts
  delete from visits; delete from zone_live;
  for i in 1..5 loop
    tok := rpad('spread' || i, 43, 'x'); a := gen_random_uuid(); vid := gen_random_uuid();
    perform create_session(encode(sha256(convert_to(tok, 'UTF8')), 'hex'), 1);
    perform ingest_visits(tok, jsonb_build_array(
      jsonb_build_object('id', vid, 'anon', a, 'zone', z, 'op', 'enter', 'at', ms - 4 * 60000),
      jsonb_build_object('id', a, 'anon', a, 'zone', st, 'op', 'enter', 'at', ms - 3 * 60000)));
    if i = 1 then keep := array[a]; else keep := keep || a; end if;
  end loop;
  perform refresh_zone_live();
  if (select active from zone_live where zone_id = z) is not null or (select active from zone_live where zone_id = st) <> 5 then raise exception '2: 5 people counted in two places'; end if;
  update visits set entered_at = entered_at - interval '40 minutes';
  for i in 1..5 loop
    select id into vid from visits where anon_id = keep[i] and zone_id = z;
    perform ingest_visits(rpad('spread' || i, 43, 'x'), jsonb_build_array(
      jsonb_build_object('id', vid, 'anon', keep[i], 'zone', z, 'op', 'exit', 'at', ms),
      jsonb_build_object('id', keep[i], 'anon', keep[i], 'zone', st, 'op', 'exit', 'at', ms, 'spd', 'vehicle')));
  end loop;
  if (select count(*) from visits where not rushed) <> 5 or (select count(*) from visits where rushed and zone_id = st) <> 5 then raise exception '2: overlapping waits count'; end if;
  -- what is marked counts nowhere: people there, waits, departures, the hourly record
  delete from visits; delete from hourly_rollups; delete from bus_departures; delete from stop_live;
  insert into visits (id, anon_id, zone_id, entered_at, last_seen_at, exited_at, exit_speed_bucket, rushed)
  select gen_random_uuid(), gen_random_uuid(), st, h + interval '1 minute', now() - interval '5 minutes', now() - interval '5 minutes', 'vehicle', true from generate_series(1, 6)
  union all select gen_random_uuid(), gen_random_uuid(), st, h + interval '1 minute', now(), null, null, true from generate_series(1, 6);
  perform refresh_zone_live(); perform refresh_stop_live(); perform rollup_hour(h);
  if (select active is not null or n_exits <> 0 from zone_live where zone_id = st) or (select typical_wait_min is not null or n_samples <> 0 from stop_live where stop_id = st)
    or exists (select 1 from bus_departures) or exists (select 1 from hourly_rollups) then raise exception '2: marked visits are counted'; end if;
  insert into visits (id, anon_id, zone_id, entered_at, last_seen_at, exited_at, exit_speed_bucket, rushed)
  select gen_random_uuid(), gen_random_uuid(), z, h + interval '1 minute', h + interval '30 minutes', h + interval '30 minutes', 'walking', g0 > 5 from generate_series(1, 9) g0;
  perform rollup_hour(h);
  if (select n_exits from hourly_rollups where zone_id = z and hour = h) <> 5 then raise exception '2: marked waits are in the hourly record'; end if;
  delete from hourly_rollups; delete from visits;
  -- a locked phone sends no exit: 25 minutes here, then seen somewhere else, still counts for its 25 minutes
  for i in 1..6 loop
    a := gen_random_uuid();
    insert into visits (id, anon_id, zone_id, entered_at, last_seen_at) values (gen_random_uuid(), a, z, h + interval '5 minutes', h + interval '30 minutes'),
      (gen_random_uuid(), a, st, h + interval '45 minutes', h + interval '50 minutes');
  end loop;
  perform rollup_hour(h);
  if abs((select active_avg from hourly_rollups where zone_id = z and hour = h) - 2.5) > 0.02 is not false then raise exception '2: people who locked their phone are missing from the hour'; end if;
  delete from hourly_rollups;
  -- ... and someone "seen" in two places for the whole hour is in the second one only
  update visits set last_seen_at = h + interval '1 hour';
  update visits set entered_at = h + interval '6 minutes' where zone_id = st;
  perform rollup_hour(h);
  if abs((select active_avg from hourly_rollups where zone_id = z and hour = h) - 0.1) > 0.02 is not false
    or abs((select active_avg from hourly_rollups where zone_id = st and hour = h) - 5.4) > 0.02 is not false then raise exception '2: 6 people kept in two places'; end if;
  delete from hourly_rollups;
  -- the busy sign of a stop, from 5 people waiting 12 minutes, moves the bus by a third of what it could
  delete from visits; delete from stop_live; delete from zone_live;
  perform refresh_zone_live(); perform refresh_stop_live(); perform estimate_journeys();
  select jsonb_object_agg(jl.option_id || ':' || nr, l->'m') into was from journey_live jl cross join lateral jsonb_array_elements(jl.legs) with ordinality x(l, nr) where l->>'z' = st and l->>'t' = 'wait';
  insert into visits (id, anon_id, zone_id, entered_at, last_seen_at, exited_at, exit_speed_bucket)
  select gen_random_uuid(), gen_random_uuid(), st, now() - interval '100 minutes', now(), now(), 'walking' from generate_series(1, 5);
  perform refresh_zone_live(); perform refresh_stop_live(); perform estimate_journeys();
  if (select level from stop_live where stop_id = st) < 4 then raise exception '2: the stop is not busy, nothing tested'; end if;
  select max((l->>'m')::real / nullif((was->>(jl.option_id || ':' || nr))::real, 0)) into est from journey_live jl cross join lateral jsonb_array_elements(jl.legs) with ordinality x(l, nr) where l->>'z' = st and l->>'t' = 'wait';
  if est is null or est <= 1.01 or est > 1.5 then raise exception '2: 5 people make the bus wait % times as long', est; end if;
  -- a bus stop's shared wait is held within the limits too
  update visits set exit_speed_bucket = 'vehicle', entered_at = now() - interval '170 minutes';
  perform refresh_stop_live();
  if (select typical_wait_min from stop_live where stop_id = st) > (select hi + 0.1 from plausible_wait(now()) where zone_id = st) then raise exception '2: a stop publishes more than its limit'; end if;
  delete from bus_departures; delete from stop_live;

  -- ---------- 3. patient fakes: the wait has a limit, and few people move it only part of the way ----------
  delete from visits;
  perform refresh_zone_live(); perform estimate_journeys();
  select (l->>'m')::real into before from journey_live jl join journey_options o on o.id = jl.option_id cross join lateral jsonb_array_elements(jl.legs) l where o.headline = trip and l->>'z' = z;
  select * into b from plausible_wait(now()) where zone_id = z;
  if b.hi > 240 or b.lo <= 0 or b.lo >= b.hi or not (before between b.lo and b.hi) then raise exception '3: odd limits % to % around %', b.lo, b.hi, before; end if;
  insert into visits (id, anon_id, zone_id, entered_at, last_seen_at, exited_at, exit_speed_bucket)
  select gen_random_uuid(), gen_random_uuid(), z, now() - interval '230 minutes', now() - g0 * interval '1 minute', now() - g0 * interval '1 minute', 'walking' from generate_series(1, 5) g0;
  perform refresh_zone_live(); perform estimate_journeys();
  select * into r from zone_live where zone_id = z;
  if r.dwell_p50 is null or r.dwell_p50 > b.hi + 0.1 or r.dwell_p90 > b.hi + 0.1 then raise exception '3: 5 people publish % min (limit %)', r.dwell_p50, b.hi; end if;
  select (l->>'m')::real into after5 from journey_live jl join journey_options o on o.id = jl.option_id cross join lateral jsonb_array_elements(jl.legs) l where o.headline = trip and l->>'z' = z;
  if abs(after5 - (before * 2 / 3 + r.dwell_p50 / 3)) > 0.3 then raise exception '3: 5 people move the bus from % to %, not a third of the way to %', before, after5, r.dwell_p50; end if;
  insert into visits (id, anon_id, zone_id, entered_at, last_seen_at, exited_at, exit_speed_bucket)
  select gen_random_uuid(), gen_random_uuid(), z, now() - interval '230 minutes', now() - g0 * interval '1 minute', now() - g0 * interval '1 minute', 'walking' from generate_series(1, 10) g0;
  perform refresh_zone_live(); perform estimate_journeys();
  select dwell_p50 into est from zone_live where zone_id = z;
  select (l->>'m')::real into after15 from journey_live jl join journey_options o on o.id = jl.option_id cross join lateral jsonb_array_elements(jl.legs) l where o.headline = trip and l->>'z' = z;
  if abs(after15 - est) > 0.3 then raise exception '3: 15 people should count in full: % against %', after15, est; end if;
  -- the hourly record is held within the limits, and the trip history has no shared waits in it at all
  update visits set entered_at = h - interval '3 hours', exited_at = h + interval '30 minutes', last_seen_at = h + interval '30 minutes';
  perform rollup_hour(h);
  if (select dwell_p50 from hourly_rollups where zone_id = z and hour = h) > (select hi + 0.1 from plausible_wait(h + interval '59 minutes') where zone_id = z) then raise exception '3: the hourly record goes past the limit'; end if;
  delete from hourly_rollups;
  insert into zone_baseline (zone_id, dow, hour, active_p50, dwell_p50, samples) values (z, extract(dow from sg_now()), extract(hour from sg_now()), null, 10, 3);
  delete from journey_samples; perform estimate_journeys();
  select sum(case when l->>'z' = z then 10 else (l->>'m')::real end) into est
    from journey_live jl join journey_options o on o.id = jl.option_id cross join lateral jsonb_array_elements(jl.legs) l where o.headline = trip;
  if (select l->>'s' from journey_live jl join journey_options o on o.id = jl.option_id cross join lateral jsonb_array_elements(jl.legs) l where o.headline = trip and l->>'z' = z) <> 'live' then raise exception '3: nothing shared to leave out'; end if;
  if exists (select 1 from journey_live jl join journey_options o on o.id = jl.option_id where o.headline = trip and jl.total_min is not null)   -- not at night, when it does not run
    and abs((select total_min from journey_samples where journey = trip) - est) > 0.2 is not false then raise exception '3: shared waits in the trip history'; end if;
  delete from zone_baseline;
  -- a jam on the road out of Singapore lets longer waits count
  select hi into est from plausible_wait(now()) where zone_id = 'sg_woodlands_dep';
  delete from road_samples where route = 'bke_woodlands'; delete from road_baseline where route = 'bke_woodlands';
  insert into road_samples (route, at, minutes) values ('bke_woodlands', now() - interval '3 hours', 10), ('bke_woodlands', now() - interval '20 minutes', 25);
  if (select hi from plausible_wait(now()) where zone_id = 'sg_woodlands_dep') <= est then raise exception '3: a jam does not widen the limit'; end if;
  -- and too short is held as well
  delete from visits;
  insert into visits (id, anon_id, zone_id, entered_at, last_seen_at, exited_at, exit_speed_bucket)
  select gen_random_uuid(), gen_random_uuid(), z, now() - g0 * interval '1 minute' - interval '30 seconds', now() - g0 * interval '1 minute', now() - g0 * interval '1 minute', 'walking' from generate_series(1, 6) g0;
  perform refresh_zone_live();
  if (select dwell_p50 from zone_live where zone_id = z) < round(b.lo::numeric, 1) - 0.1 then raise exception '3: a 30-second checkpoint was published'; end if;

  -- ... but a bus that was just there is not made to look slow: honest short waits at a stop stay short
  delete from visits;
  insert into visits (id, anon_id, zone_id, entered_at, last_seen_at, exited_at, exit_speed_bucket)
  select gen_random_uuid(), gen_random_uuid(), st, now() - g0 * interval '1 minute' - interval '2 minutes', now() - g0 * interval '1 minute', now() - g0 * interval '1 minute', 'vehicle' from generate_series(1, 15) g0;
  perform refresh_zone_live(); perform refresh_stop_live();
  if (select typical_wait_min from stop_live where stop_id = st) <> 2 or (select level from stop_live where stop_id = st) > 2 then raise exception '3: a 2-minute wait at a stop is published as %', (select typical_wait_min from stop_live where stop_id = st); end if;
  delete from bus_departures; delete from stop_live;

  -- ---------- 4. one bad hour never becomes "the usual" ----------
  delete from visits; delete from hourly_rollups;
  insert into hourly_rollups (zone_id, hour, active_avg, dwell_p50, dwell_p80, n_exits) values (z, h, 9, 80, 90, 9), (z, h - interval '7 days', 9, 80, 90, 9);
  perform refresh_baselines();
  if exists (select 1 from zone_baseline where zone_id = z and dwell_p50 is not null) then raise exception '4: two weeks of one hour became the usual'; end if;
  if exists (select 1 from zone_baseline where zone_id = z and active_p50 is not null) then raise exception '4: two weeks became the usual number of people'; end if;
  insert into hourly_rollups (zone_id, hour, active_avg, dwell_p50, dwell_p80, n_exits) values (z, h - interval '14 days', 9, 20, 25, 9);
  perform refresh_baselines();
  if (select dwell_p50 from zone_baseline where zone_id = z) is distinct from 80::real then raise exception '4: three weeks give no usual'; end if;

  -- ---------- 5. the switch, and clearing a bad stretch ----------
  insert into visits (id, anon_id, zone_id, entered_at, last_seen_at, exited_at, exit_speed_bucket)
  select gen_random_uuid(), gen_random_uuid(), z, now() - interval '30 minutes', now() - g0 * interval '1 minute', now() - g0 * interval '1 minute', 'walking' from generate_series(1, 8) g0;
  perform refresh_zone_live();
  if (select dwell_p50 from zone_live where zone_id = z) is null then raise exception '5: nothing to switch off'; end if;
  insert into bus_departures (stop_id, departed_at, n_devices) values (st, now() - interval '10 minutes', 6);
  perform refresh_stop_live();
  if (select last_departure_at from stop_live where stop_id = st) is null then raise exception '5: no departure to hide'; end if;
  insert into answer_hourly (trip, mode, hour, minutes) values ('causeway_sg_to_jb', 'bus', h, 99);
  insert into forecast_hourly (trip, mode, hour, minutes) values ('causeway_sg_to_jb', 'bus', h, 99);
  insert into app_config (key, value) values ('crowd', '"off"') on conflict (key) do update set value = excluded.value;
  if exists (select 1 from zone_baseline where dwell_p50 is not null) then raise exception '5: the usual still comes from shared waits'; end if;
  if (select last_departure_at from stop_live where stop_id = st) is not null then raise exception '5: a departure still published'; end if;
  if build_snapshot()->'zones' ? z then raise exception '5: shared times still published with the switch off'; end if;
  delete from app_config where key = 'crowd';
  if not build_snapshot()->'zones' ? z then raise exception '5: switched on again, still nothing'; end if;
  perform discard_shared(h - interval '1 hour', now());
  select count(*) into n from visits; if n <> 0 then raise exception '5: % visits left', n; end if;
  if exists (select 1 from bus_departures) or exists (select 1 from answer_hourly where hour = h) or exists (select 1 from forecast_hourly where hour = h) then raise exception '5: departures or shown times left'; end if;
  if exists (select 1 from hourly_rollups where hour >= h) or not exists (select 1 from hourly_rollups where hour = h - interval '7 days') then raise exception '5: cleared the wrong hours'; end if;

  -- ---------- 6. who may call what ----------
  for r in select p.oid::regprocedure::text f from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('plausible_wait', 'discard_shared', 'crowd_switched')
    and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')) loop
    raise exception '6: anyone can call %', r.f;
  end loop;
  if not has_function_privilege('anon', 'public.ingest_visits(text, jsonb)', 'execute') then raise exception '6: phones can no longer send'; end if;
end $$;
