-- "Shown only when at least 5 people contributed": 4 people, or one phone counted 5 times, must never reach a published file.
-- Run inside a transaction that is rolled back (privacy.test.ts does). Any broken promise raises an exception.
do $$
declare
  z text := 'my_bsi_arr';          -- a checkpoint on the bus trip SG -> JB
  st text := 'st_kranji_mrt';      -- a bus stop
  trip text;
  h timestamptz := date_trunc('hour', now()) - interval '2 hours';
  r record;
  j jsonb;
  tok text := repeat('t', 43);
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); vid uuid;
  n int;
begin
  select o.headline into strict trip from journey_options o cross join lateral jsonb_array_elements(o.legs) l
    where o.headline is not null and l->>'t' = 'ciq' and l->>'z' = z limit 1;
  delete from visits; delete from hourly_rollups; delete from zone_baseline; delete from bus_departures; delete from stop_live; delete from zone_live;

  -- ---------- the hourly history ----------
  -- 4 people, one of them twice: 5 visits
  insert into visits (id, anon_id, zone_id, entered_at, last_seen_at, exited_at, exit_speed_bucket)
  select gen_random_uuid(), ('00000000-0000-0000-0000-00000000000' || least(g, 4))::uuid, z, h + g * interval '5 minutes', h + g * interval '5 minutes' + interval '10 minutes',
         h + g * interval '5 minutes' + interval '10 minutes', 'walking' from generate_series(1, 5) g;
  perform rollup_hour(h);
  select count(*) into n from hourly_rollups where zone_id = z;
  if n <> 0 then raise exception 'rollup: % row(s) kept for 4 people', n; end if;
  -- a fifth person inside for the whole hour, not yet out: 5 people were there, but only 4 waits are known
  insert into visits (id, anon_id, zone_id, entered_at, last_seen_at) values (gen_random_uuid(), '00000000-0000-0000-0000-000000000005', z, h, h + interval '1 hour');
  perform rollup_hour(h);
  select * into r from hourly_rollups where zone_id = z;
  if r.active_avg is null then raise exception 'rollup: 5 people give no hourly figure'; end if;
  if r.dwell_p50 is not null or r.dwell_p80 is not null or r.n_exits <> 0 then raise exception 'rollup: a wait kept from 4 people (% exits)', r.n_exits; end if;
  -- one phone sending the same stay 50 times is still one person there
  insert into visits (id, anon_id, zone_id, entered_at, last_seen_at)
  select gen_random_uuid(), '00000000-0000-0000-0000-000000000005', z, h, h + interval '1 hour' from generate_series(1, 50);
  perform rollup_hour(h);
  if (select active_avg from hourly_rollups where zone_id = z) > 5 then raise exception 'rollup: more people there than there are people'; end if;
  delete from visits where id in (select id from visits where anon_id = '00000000-0000-0000-0000-000000000005' limit 50);
  -- the fifth person leaves: now there are 5 waits
  update visits set exited_at = h + interval '50 minutes', exit_speed_bucket = 'walking' where anon_id = '00000000-0000-0000-0000-000000000005';
  perform rollup_hour(h);
  select * into r from hourly_rollups where zone_id = z;
  if r.dwell_p50 is distinct from 10::real or r.n_exits <> 5 then raise exception 'rollup: 5 people give wait % from %', r.dwell_p50, r.n_exits; end if;
  j := build_history(trip)->'ciq'->z;
  if jsonb_array_length(j) <> 1 or (j->0->>2)::real <> 10 then raise exception 'history: 5 people not shown: %', j; end if;
  -- second barrier: a row that should never have been kept is not published and never becomes "usual"
  update hourly_rollups set n_exits = 4 where zone_id = z;
  perform refresh_baselines();
  if (build_history(trip)->'ciq'->z->0->>2) is not null then raise exception 'history: a wait from 4 people is published'; end if;
  select count(*) into n from zone_baseline where dwell_p50 is not null;
  if n <> 0 then raise exception 'usual times: built from 4 people'; end if;

  -- ---------- the live figures ----------
  delete from visits;
  insert into visits (id, anon_id, zone_id, entered_at, last_seen_at)            -- one phone, 6 open visits
  select gen_random_uuid(), a, z, now() - interval '9 minutes', now() from generate_series(1, 6);
  insert into visits (id, anon_id, zone_id, entered_at, last_seen_at, exited_at, exit_speed_bucket)   -- and 6 finished ones
  select gen_random_uuid(), a, z, now() - interval '20 minutes', now() - g * interval '1 minute', now() - g * interval '1 minute', 'walking' from generate_series(1, 6) g;
  perform refresh_zone_live();
  select * into r from zone_live where zone_id = z;
  if not r.suppressed or r.active is not null or r.dwell_p50 is not null or r.level is not null then raise exception 'live: one phone counted as 5 people'; end if;
  if build_snapshot()->'zones' ? z then raise exception 'snapshot: one phone published'; end if;
  insert into visits (id, anon_id, zone_id, entered_at, last_seen_at, exited_at, exit_speed_bucket)   -- 4 more people: 5 in all
  select gen_random_uuid(), gen_random_uuid(), z, now() - interval '32 minutes', now() - interval '2 minutes', now() - interval '2 minutes', 'walking' from generate_series(1, 4);
  perform refresh_zone_live();
  select * into r from zone_live where zone_id = z;
  -- each person counts once, so the phone with 6 visits does not pull the middle down
  if r.suppressed or r.n_exits <> 5 or r.dwell_p50 is distinct from 30::real then raise exception 'live: 5 people give % from %', r.dwell_p50, r.n_exits; end if;
  if r.active is not null then raise exception 'live: "people there now" shown for one phone'; end if;

  -- ---------- bus departures and stop waits ----------
  delete from visits;
  insert into visits (id, anon_id, zone_id, entered_at, last_seen_at, exited_at, exit_speed_bucket)
  select gen_random_uuid(), ('00000000-0000-0000-0000-00000000000' || least(g, 4))::uuid, st, now() - interval '20 minutes', x, x, 'vehicle'
  from generate_series(1, 6) g cross join lateral (select now() - interval '9 minutes' + g * interval '2 seconds' x) q;
  perform refresh_zone_live(); perform refresh_stop_live();
  select count(*) into n from bus_departures;
  if n <> 0 then raise exception 'departures: a bus published from 4 people'; end if;
  select * into r from stop_live where stop_id = st;
  if r.typical_wait_min is not null then raise exception 'stops: a wait published from 4 people'; end if;
  insert into visits (id, anon_id, zone_id, entered_at, last_seen_at, exited_at, exit_speed_bucket)
  values (gen_random_uuid(), '00000000-0000-0000-0000-000000000005', st, now() - interval '20 minutes', now() - interval '9 minutes', now() - interval '9 minutes', 'vehicle');
  -- one of the five is next seen in JB: that must not name the bus
  insert into visits (id, anon_id, zone_id, entered_at, last_seen_at) values (gen_random_uuid(), '00000000-0000-0000-0000-000000000005', z, now() - interval '3 minutes', now());
  perform refresh_zone_live(); perform refresh_stop_live();
  select * into r from stop_live where stop_id = st;
  if r.last_departure_at is null or r.typical_wait_min is null then raise exception 'departures: 5 people give no bus'; end if;
  if r.last_departure_at <> date_trunc('minute', r.last_departure_at) then raise exception 'departures: time finer than a minute'; end if;
  if r.last_departure_route is not null then raise exception 'departures: route guessed from one phone'; end if;
  insert into visits (id, anon_id, zone_id, entered_at, last_seen_at)
  select gen_random_uuid(), ('00000000-0000-0000-0000-00000000000' || g)::uuid, z, now() - interval '3 minutes', now() from generate_series(1, 4) g;
  perform refresh_stop_live();
  select * into r from stop_live where stop_id = st;
  if r.last_departure_route is null then raise exception 'departures: 5 people give no route'; end if;

  -- ---------- one session, one anonymous ID ----------
  delete from visits; delete from retired_ids;
  perform create_session(encode(sha256(convert_to(tok, 'UTF8')), 'hex'), 1);
  vid := gen_random_uuid();
  -- a batch with two IDs: only the first counts
  j := ingest_visits(tok, jsonb_build_array(
    jsonb_build_object('id', vid, 'anon', a, 'zone', z, 'op', 'enter', 'at', extract(epoch from now()) * 1000),
    jsonb_build_object('id', gen_random_uuid(), 'anon', b, 'zone', z, 'op', 'enter', 'at', extract(epoch from now()) * 1000)));
  if (j->>'accepted')::int <> 1 or (j->>'skipped')::int <> 1 then raise exception 'session: a second ID in the batch: %', j; end if;
  j := ingest_visits(tok, jsonb_build_array(jsonb_build_object('id', vid, 'anon', a, 'zone', z, 'op', 'seen', 'at', extract(epoch from now()) * 1000)));
  if (j->>'accepted')::int <> 1 then raise exception 'session: its own ID is refused: %', j; end if;
  begin
    perform ingest_visits(tok, jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'anon', b, 'zone', z, 'op', 'enter', 'at', extract(epoch from now()) * 1000)));
    raise exception 'session: a second ID is accepted';
  exception when invalid_authorization_specification then null;   -- the app then asks for a new session
  end;
  select count(distinct anon_id) into n from visits;
  if n <> 1 then raise exception 'session: % IDs stored', n; end if;
  if exists (select 1 from sessions s where s::text like '%' || a::text || '%') then raise exception 'session: the ID is readable in the session'; end if;
  if (retire_anon_id(tok, a)->>'deleted')::int <> 1 then raise exception 'retire: visits left'; end if;
end $$;
