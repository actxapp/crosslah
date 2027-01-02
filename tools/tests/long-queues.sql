-- road_queue_long(), its switch and the trial's columns (v2.2.0). Run inside a transaction that is rolled back.
-- mix: green, yellow, red, dark red (per cent) for each of the 5 parts; -1 = not read. admin_road_far: one stretch.
delete from admin_road_reads; delete from admin_road_far;
delete from app_config where key in ('road_queue', 'queue_km', 'road_parts');
insert into admin_road_reads (trip, at, mix, parts) values
  ('causeway_sg_to_jb', now() - interval '2 minutes', '{0,0,0,100, 0,0,0,100, 0,0,0,100, 0,0,0,100, 0,0,0,100}', '{3,3,3,3,3}'),
  ('causeway_jb_to_sg', now() - interval '2 minutes', '{0,0,0,100, 0,0,0,100, 100,0,0,0, 100,0,0,0, 0,0,0,100}', '{3,3,0,0,3}'),
  ('second_link_sg_to_jb', now() - interval '2 minutes', '{0,0,0,100, 0,0,0,100, 100,0,0,0, 100,0,0,0, 0,0,0,100}', '{3,3,0,0,3}'),
  ('second_link_jb_to_sg', now() - interval '2 minutes', '{0,0,0,100, 0,0,0,100, 100,0,0,0, 100,0,0,0, 0,0,0,100}', '{3,3,0,0,3}');
insert into admin_road_far (trip, at, mix) values
  ('causeway_sg_to_jb', now() - interval '2 minutes', '{0,0,0,100}'),
  ('second_link_jb_to_sg', now() - interval '2 minutes', '{100,0,0,0}');   -- the end of the queue is seen; for causeway_jb_to_sg nothing was read there
do $$
declare q jsonb; t jsonb; b jsonb := road_queue(); a jsonb := road_queue(true); h timestamptz := date_trunc('hour', now());
begin
  q := road_queue_long(); t := q->'trips'->'causeway_sg_to_jb';
  if (q->>'v')::int is distinct from 2 or (q->>'rate')::numeric is distinct from 12 then raise exception 'shape: %', q; end if;
  -- ---------- full to the end: 25 minutes a km, 1.80 km before Woodlands and 1.68 km of bridge and road to JB, and it may go on ----------
  if (t->>'rate')::numeric is distinct from 25 or (t->>'before')::numeric is distinct from 45.0 or (t->>'bridge')::numeric is distinct from 42.0
    or (t->>'open')::boolean is distinct from true then raise exception 'full: %', t; end if;
  -- ---------- whether the end is seen ----------
  if (q->'trips'->'second_link_sg_to_jb'->>'open')::boolean is distinct from true then raise exception 'to Tuas the maps end at 1.46 km: %', q; end if;
  if (q->'trips'->'causeway_jb_to_sg'->>'open')::boolean is distinct from true then raise exception 'further back not read, so the end is not known: %', q; end if;
  if (q->'trips'->'second_link_jb_to_sg'->>'open')::boolean is distinct from false then raise exception 'the road further back is free: %', q; end if;
  -- under half the way full: the ordinary 12
  if (q->'trips'->'second_link_sg_to_jb'->>'rate')::numeric is distinct from 12 or (q->'trips'->'second_link_sg_to_jb'->>'before')::numeric is distinct from 17.5 then raise exception 'ordinary queue: %', q; end if;
  -- slow road is 0.35 of a km, but it is queue to the end all the same; a little over three quarters full is half way between 12 and 25
  update admin_road_reads set mix = '{0,0,100,0, 0,0,0,100, 0,0,100,0, 0,0,100,0, 0,0,0,100}' where trip = 'causeway_sg_to_jb';
  update admin_road_far set mix = '{0,0,100,0}' where trip = 'causeway_sg_to_jb';
  t := road_queue_long()->'trips'->'causeway_sg_to_jb';
  if (t->>'rate')::numeric is distinct from 12 or (t->>'before')::numeric is distinct from 7.6 or (t->>'open')::boolean is distinct from true then raise exception 'slow all the way: %', t; end if;
  update admin_road_reads set mix = '{0,0,0,100, 0,0,0,100, 50,0,0,50, 45,0,0,55, 0,0,0,100}' where trip = 'causeway_sg_to_jb';
  update admin_road_far set mix = '{0,0,0,100}' where trip = 'causeway_sg_to_jb';
  t := road_queue_long()->'trips'->'causeway_sg_to_jb';   -- (1.80 + 0.535 + 0.3355) / 3.48 = 0.767 full: 18.95
  if (t->>'rate')::numeric is distinct from 19.0 then raise exception 'in between: %', t; end if;
  -- 80% of the first stretch: the queue ends before it
  update admin_road_reads set mix = '{20,0,0,80, 0,0,0,100, 0,0,0,100, 0,0,0,100, 0,0,0,100}' where trip = 'causeway_sg_to_jb';
  if (road_queue_long()->'trips'->'causeway_sg_to_jb'->>'open')::boolean then raise exception 'its end is seen: %', road_queue_long(); end if;
  update admin_road_reads set mix = '{0,0,0,100, 0,0,0,100, 0,0,0,100, 0,0,0,100, 0,0,0,100}' where trip = 'causeway_sg_to_jb';
  -- a part not read is not clear, and the way is not called full for it
  update admin_road_reads set mix = '{0,0,0,100, 0,0,0,100, 0,0,0,100, -1,-1,-1,-1, 0,0,0,100}' where trip = 'causeway_sg_to_jb';
  t := road_queue_long()->'trips'->'causeway_sg_to_jb';
  if t->'bridge' is distinct from 'null'::jsonb or (t->>'rate')::numeric >= 13 then raise exception 'part not read: %', t; end if;
  update admin_road_reads set mix = '{0,0,0,100, 0,0,0,100, 0,0,0,100, 0,0,0,100, 0,0,0,100}' where trip = 'causeway_sg_to_jb';

  -- ---------- the rates ----------
  insert into app_config (key, value) values ('road_queue', '{"on": true, "min_per_km": 12, "by_trip": {"causeway_sg_to_jb": [10, 20], "second_link_sg_to_jb": ["x", 9]}}');
  q := road_queue_long()->'trips';
  if (q->'causeway_sg_to_jb'->>'rate')::numeric is distinct from 20 or (q->'causeway_sg_to_jb'->>'before')::numeric is distinct from 36.0 then raise exception 'by_trip: %', q; end if;
  if (q->'second_link_sg_to_jb'->>'rate')::numeric is distinct from 12 then raise exception 'a word is not a rate: %', q; end if;
  update app_config set value = '{"on": true, "min_per_km": 14, "full_min_per_km": 8}' where key = 'road_queue';
  if (road_queue_long()->'trips'->'causeway_sg_to_jb'->>'rate')::numeric is distinct from 14 then raise exception 'full under the ordinary one: %', road_queue_long(); end if;
  update app_config set value = '{"on": true, "min_per_km": "a", "full_min_per_km": 900, "by_trip": 3}' where key = 'road_queue';
  if (road_queue_long()->'trips'->'causeway_sg_to_jb'->>'rate')::numeric is distinct from 60 then raise exception 'the limit: %', road_queue_long(); end if;

  -- ---------- the switch ----------
  update app_config set value = '{"on": true, "min_per_km": 12}' where key = 'road_queue';
  if road_queue() is distinct from b or road_queue(true) is distinct from a or road_queue() ? 'v' then raise exception 'changed without the switch'; end if;
  if build_snapshot()->'queue' ? 'v' then raise exception 'the snapshot without the switch'; end if;
  update app_config set value = value || '{"long": "yes"}' where key = 'road_queue';
  if road_queue() is distinct from b then raise exception 'a word is not true'; end if;
  update app_config set value = value || '{"long": true, "all": true}' where key = 'road_queue';
  if road_queue() is distinct from road_queue_long() or build_snapshot()->'queue'->'trips' is distinct from road_queue_long()->'trips'
    or (build_snapshot()->'queue'->>'v')::int is distinct from 2 then raise exception 'the switch: %', build_snapshot()->'queue'; end if;
  if road_queue(true) is distinct from a or road_queue(false) is distinct from b then raise exception 'the setting overrules the call'; end if;
  update app_config set value = value || '{"on": false}' where key = 'road_queue';
  if coalesce(build_snapshot()->'queue', 'null'::jsonb) <> 'null'::jsonb then raise exception 'off is off'; end if;
  -- old readings say nothing
  update admin_road_reads set at = at - interval '19 minutes';
  if road_queue_long()->'trips' is distinct from '{}'::jsonb then raise exception 'old readings: %', road_queue_long(); end if;
  delete from admin_road_reads;
  if road_queue_long()->'trips' is distinct from '{}'::jsonb then raise exception 'no readings'; end if;

  -- ---------- the trial ----------
  perform log_answer_trial(jsonb_build_array(
    jsonb_build_object('trip', 'causeway_sg_to_jb', 'mode', 'car', 'hour', h, 'without', 58, 'with_long', 114, 'long_lo', 98, 'long_hi', 132, 'long_open', true),
    jsonb_build_object('trip', 'causeway_sg_to_jb', 'mode', 'moto', 'hour', h, 'without', 30)));   -- nothing new to compare: skipped
  if (select array_agg(row(with_long, long_lo, long_hi, long_open)::text) from answer_trial where hour = h) is distinct from array['(114,98,132,t)'] then raise exception 'trial'; end if;
  perform log_answer_trial(jsonb_build_array(jsonb_build_object('trip', 'causeway_sg_to_jb', 'mode', 'car', 'hour', h, 'without', 58, 'with_all', 70, 'with_long', 104, 'long_open', false)));
  if (select row(with_all, with_long, long_lo, long_open)::text from answer_trial where hour = h) is distinct from '(70,104,,f)' then raise exception 'trial, again'; end if;
  -- one bad row does not cost the others
  perform log_answer_trial(jsonb_build_array(
    jsonb_build_object('trip', 'causeway_jb_to_sg', 'mode', 'car', 'hour', h, 'without', 20, 'with_long', 9999),
    jsonb_build_object('trip', 'second_link_jb_to_sg', 'mode', 'car', 'hour', h, 'without', 20, 'with_long', 25)));
  if (select array_agg(trip order by trip) from answer_trial where hour = h) is distinct from array['causeway_sg_to_jb', 'second_link_jb_to_sg'] then raise exception 'a bad row'; end if;

  -- ---------- who may call them ----------
  if exists (select 1 from pg_proc p, unnest(array['anon', 'authenticated']) r where p.pronamespace = 'public'::regnamespace
             and p.proname in ('road_queue', 'road_queue_long', 'log_answer_trial') and has_function_privilege(r, p.oid, 'execute')) then raise exception 'open to visitors'; end if;
  if not has_function_privilege('service_role', 'public.road_queue_long()', 'execute') then raise exception 'closed to the Worker'; end if;
end $$;
