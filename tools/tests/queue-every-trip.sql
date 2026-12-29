-- road_queue(true), queue_km() and the trial's third time (v1.8.0). Run inside a transaction that is rolled back.
-- mix: green, yellow, red, dark red (per cent) for each of the 5 parts; -1 = not read. admin_road_far: one stretch.
delete from admin_road_reads; delete from admin_road_far;
delete from app_config where key in ('road_queue', 'queue_km', 'road_parts');
insert into admin_road_reads (trip, at, mix, parts) values
  -- first stretch full (60 + 38 = 98%), then not full (80%)
  ('causeway_sg_to_jb', now() - interval '2 minutes', '{0,2,60,38, 0,0,0,100, 100,0,0,0, 0,0,0,100, 0,0,0,100}', '{3,3,0,3,3}'),
  ('causeway_sg_to_jb', now() - interval '7 minutes', '{20,0,0,80, 0,0,0,100, 100,0,0,0, 0,0,0,100, 0,0,0,100}', '{3,3,0,3,3}'),
  -- half an hour before the newest: no queue but 0.61 km before the JB checkpoint; and one read just outside the window
  ('causeway_sg_to_jb', now() - interval '32 minutes', '{100,0,0,0, 0,0,0,100, 100,0,0,0, 0,0,0,100, 0,0,0,100}', '{0,3,0,3,3}'),
  ('causeway_sg_to_jb', now() - interval '47 minutes', '{0,0,0,100, 0,0,0,100, 0,0,0,100, 0,0,0,100, 0,0,0,100}', '{3,3,3,3,3}'),
  -- full, but nothing read further back
  ('causeway_jb_to_sg', now() - interval '2 minutes', '{0,0,0,100, 0,0,0,100, 100,0,0,0, 100,0,0,0, 0,0,0,100}', '{3,3,0,0,3}'),
  ('second_link_sg_to_jb', now() - interval '2 minutes', '{50,0,0,50, 0,0,0,100, 100,0,0,0, 100,0,0,0, 0,0,0,100}', '{1,3,0,0,3}'),
  -- the last stretch was not read
  ('second_link_jb_to_sg', now() - interval '2 minutes', '{0,0,0,100, 0,0,0,100, 100,0,0,0, -1,-1,-1,-1, 0,0,0,100}', '{3,3,0,null,3}');
insert into admin_road_far (trip, at, mix) values
  ('causeway_sg_to_jb', now() - interval '2 minutes', '{0,0,50,50}'),
  ('causeway_sg_to_jb', now() - interval '7 minutes', '{0,0,0,100}'),
  ('second_link_jb_to_sg', now() - interval '2 minutes', '{0,0,0,100}');
do $$
declare q jsonb := road_queue(true)->'trips'; b jsonb := road_queue()->'trips'; k jsonb := queue_km(); c jsonb;
begin
  -- ---------- the estimate's minutes: 12 a km, red counts 0.35 ----------
  -- before Woodlands: ((0.38 + 0.35 x 0.6) x 1.12 + (0.5 + 0.35 x 0.5) x 0.68, and 0.8 x 1.12) / 2 = (1.1198 + 0.896) / 2 km
  if (q->'causeway_sg_to_jb'->>'before')::numeric is distinct from 12.1 then raise exception 'Causeway to JB, before: %', q; end if;
  if (q->'causeway_sg_to_jb'->>'bridge')::numeric is distinct from 7.3 then raise exception 'Causeway to JB, bridge: %', q; end if;
  if (q->'second_link_sg_to_jb'->>'before')::numeric is distinct from 8.8 then raise exception 'before Tuas: %', q; end if;
  -- nothing read further back: the first stretch alone, 1.44 km
  if (q->'causeway_jb_to_sg'->>'before')::numeric is distinct from 17.3 then raise exception 'far unread: %', q; end if;
  if (q->'second_link_jb_to_sg'->>'before')::numeric is distinct from 40.7 then raise exception '1.58 + 1.81 km: %', q; end if;
  -- without "all" nothing of it: the same three trips, no road to Tuas, nothing further back
  if b ? 'causeway_sg_to_jb' or b->'second_link_sg_to_jb'->'before' is distinct from 'null'::jsonb then raise exception 'base: %', b; end if;
  if (b->'second_link_jb_to_sg'->>'before')::numeric is distinct from 19.0 then raise exception 'base with the far stretch: %', b; end if;
  if road_queue(false)->'trips' is distinct from b then raise exception 'false is not the base'; end if;
  -- the setting; a call's own word wins over it
  insert into app_config (key, value) values ('road_queue', '{"on": true, "min_per_km": 12, "all": true}');
  if road_queue()->'trips' is distinct from q then raise exception 'the setting is ignored'; end if;
  if road_queue(false)->'trips' is distinct from b then raise exception 'the setting overrules the call'; end if;
  if build_snapshot()->'queue'->'trips' is distinct from q then raise exception 'not in the snapshot'; end if;
  update app_config set value = '{"on": true, "all": "yes"}' where key = 'road_queue';
  if road_queue()->'trips' is distinct from b then raise exception 'a word is not true'; end if;

  -- ---------- the km visitors see: red in full ----------
  c := k->'causeway_sg_to_jb';
  -- slow (0.6 x 1.12 + 0.5 x 0.68) / 2, jammed (0.38 x 1.12 + 0.5 x 0.68 + 0.8 x 1.12) / 2, of 1.12 + 0.68
  if c->'q'->0 is distinct from '[0.51, 0.83, 1.80]'::jsonb then raise exception 'before Woodlands: %', c; end if;
  if c->'q'->1 is distinct from '[0.00, 0.00, 1.07]'::jsonb or c->'q'->2 is distinct from '[0.00, 0.61, 0.61]'::jsonb then raise exception 'the rest: %', c; end if;
  -- the read 47 minutes ago is 45 before the newest: too old for "half an hour ago"
  if c->'was' is distinct from '[0.00, 0.00, 0.61]'::jsonb then raise exception 'half an hour ago: %', c; end if;
  if k->'second_link_sg_to_jb'->'q'->0 is distinct from '[0.00, 0.73, 1.46]'::jsonb then raise exception 'before Tuas: %', k; end if;
  if k->'second_link_sg_to_jb'->'was' is distinct from 'null'::jsonb then raise exception 'made-up past: %', k; end if;
  if k->'second_link_jb_to_sg'->'q'->2 is distinct from 'null'::jsonb then raise exception 'a stretch not read is not clear: %', k; end if;

  -- full to the end of the first stretch with nothing read further back: how long is not known, so no number
  if k->'causeway_jb_to_sg'->'q'->0 is distinct from 'null'::jsonb then raise exception 'the road further back was not read: %', k; end if;
  -- one such reading beside a good one: the good one decides
  insert into admin_road_reads (trip, at, mix, parts) values ('causeway_jb_to_sg', now() - interval '7 minutes', '{0,0,0,100, 0,0,0,100, 100,0,0,0, 100,0,0,0, 0,0,0,100}', '{3,3,0,0,3}');
  insert into admin_road_far (trip, at, mix) values ('causeway_jb_to_sg', now() - interval '7 minutes', '{0,0,0,100}');
  if queue_km()->'causeway_jb_to_sg'->'q'->0 is distinct from '[0.00, 1.88, 1.88]'::jsonb then raise exception 'one lost reading: %', queue_km(); end if;

  -- ---------- the switch ----------
  insert into app_config (key, value) values ('road_parts', '"on"');
  c := build_snapshot()->'roads'->'trips'->'causeway_sg_to_jb';
  if c->'r' is null or c ?| array['q', 'was'] then raise exception 'km without a switch: %', c; end if;
  insert into app_config (key, value) values ('queue_km', '"off"');
  if build_snapshot()->'roads'->'trips'->'causeway_sg_to_jb' ? 'q' then raise exception 'km while off'; end if;
  update app_config set value = '"on"' where key = 'queue_km';
  if build_snapshot()->'roads'->'trips'->'causeway_sg_to_jb' is distinct from c || (k->'causeway_sg_to_jb') then raise exception 'km while on: %', build_snapshot()->'roads'; end if;
  -- ---------- the usual km per kind of day and hour, for Trends ----------
  -- 5 whole days before today, all first stretches full; the road further back read from the third day on; the bridge read on 2 only
  delete from admin_road_reads; delete from admin_road_far;
  delete from app_config where key = 'skip_days';
  insert into admin_road_reads (trip, at, mix, parts)
  select 'causeway_sg_to_jb', g at time zone 'Asia/Singapore', case when g::date >= sg_now()::date - 2 then '{0,0,50,50, 0,0,0,100, 0,0,100,0, 50,0,25,25, 0,0,0,100}'::smallint[]
    else '{0,0,50,50, 0,0,0,100, -1,-1,-1,-1, 50,0,25,25, 0,0,0,100}'::smallint[] end, '{3,3,2,1,3}'
  from generate_series((sg_now()::date - 5)::timestamp, sg_now()::date::timestamp - interval '1 hour', interval '1 hour') g;
  insert into admin_road_far select trip, at, '{0,0,0,100}' from admin_road_reads where (at at time zone 'Asia/Singapore')::date >= sg_now()::date - 3;
  -- every day a holiday, so all five are one kind whatever today is
  update app_config set value = jsonb_build_object('public', (select jsonb_agg(jsonb_build_object('date', d::date)) from generate_series(sg_now()::date - 6, sg_now()::date + 1, interval '1 day') d)) where key = 'holidays';
  c := (select doc from road_kind_usuals(array['causeway_sg_to_jb']));
  if jsonb_array_length(c->'cells') <> 24 then raise exception 'cells: %', c; end if;
  -- 1.80: the 2 days before the road further back was read do not count, they would make it shorter; the bridge was read on 2 days only; 0.5 x 0.61
  if exists (select 1 from jsonb_array_elements(c->'cells') x where x->6 is distinct from '1.80'::jsonb) then raise exception 'usual km: %', c->'cells'->0; end if;
  if exists (select 1 from jsonb_array_elements(c->'cells') x where jsonb_array_length(x) <> 9 or x->7 <> 'null' or x->8 <> '0.31') then raise exception 'usual km, the rest: %', c->'cells'->0; end if;
  -- to Tuas the maps end after the first stretch: every day counts, with or without readings further back
  update admin_road_reads set trip = 'second_link_sg_to_jb';
  if exists (select 1 from jsonb_array_elements((select doc from road_kind_usuals(array['second_link_sg_to_jb']))->'cells') x where x->6 is distinct from '1.46'::jsonb) then raise exception 'usual km to Tuas'; end if;
  update admin_road_reads set trip = 'causeway_sg_to_jb';
  update app_config set value = '"off"' where key = 'queue_km';
  if exists (select 1 from jsonb_array_elements((select doc from road_kind_usuals(array['causeway_sg_to_jb']))->'cells') x where jsonb_array_length(x) <> 6) then raise exception 'usual km while off'; end if;
  update app_config set value = '"on"' where key = 'queue_km';

  delete from admin_road_reads;
  insert into admin_road_reads (trip, at, mix, parts) values ('causeway_sg_to_jb', now() - interval '2 minutes', '{0,0,0,100, 0,0,0,100, 0,0,0,100, 0,0,0,100, 0,0,0,100}', '{3,3,3,3,3}');
  -- readings that stopped 20 minutes ago give no km
  update admin_road_reads set at = at - interval '19 minutes';
  if queue_km() is distinct from '{}'::jsonb then raise exception 'old km: %', queue_km(); end if;
  delete from admin_road_reads;
  if queue_km() is distinct from '{}'::jsonb or build_snapshot()->'roads' is distinct from 'null'::jsonb then raise exception 'no readings'; end if;

  -- ---------- the trial ----------
  perform log_answer_trial(jsonb_build_array(
    jsonb_build_object('trip', 'causeway_sg_to_jb', 'mode', 'car', 'hour', date_trunc('hour', now()), 'without', 30, 'with_all', 45),
    jsonb_build_object('trip', 'causeway_sg_to_jb', 'mode', 'moto', 'hour', date_trunc('hour', now()), 'without', 30)));  -- no new time: skipped
  if (select array_agg(with_all) from answer_trial where hour = date_trunc('hour', now())) is distinct from array[45]::real[] then raise exception 'trial'; end if;
  perform log_answer_trial(jsonb_build_array(
    jsonb_build_object('trip', 'causeway_sg_to_jb', 'mode', 'car', 'hour', date_trunc('hour', now()), 'without', 30, 'with_queue', 40, 'with_all', 50)));
  if (select array[with_queue, with_all] from answer_trial where hour = date_trunc('hour', now())) is distinct from array[40, 50]::real[] then raise exception 'trial, again'; end if;

  -- ---------- who may call them ----------
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'road_queue') <> 1 then raise exception 'two road_queue'; end if;
  if exists (select 1 from pg_proc p, unnest(array['anon', 'authenticated']) r where p.pronamespace = 'public'::regnamespace
             and p.proname in ('road_queue', 'queue_km', 'queue_stretches', 'road_parts', 'log_answer_trial') and has_function_privilege(r, p.oid, 'execute')) then raise exception 'open to visitors'; end if;
  if not has_function_privilege('service_role', 'public.road_queue(boolean)', 'execute') or not has_function_privilege('service_role', 'public.queue_km()', 'execute') then raise exception 'closed to the Worker'; end if;
end $$;
