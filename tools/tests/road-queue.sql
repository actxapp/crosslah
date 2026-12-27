-- road_queue(): queue minutes per trip from the stored colour shares. Run inside a transaction that is rolled back.
-- mix: green, yellow, red, dark red (per cent) for each of the 5 parts; -1 = not read.
delete from admin_road_reads;
delete from admin_road_close;
delete from app_config where key = 'road_queue';
insert into admin_road_reads (trip, at, mix, parts) values
  ('causeway_jb_to_sg', now() - interval '2 minutes', '{50,0,0,50, 0,0,0,100, 0,0,100,0, 0,0,0,100, 0,0,0,100}', '{1,3,2,3,3}'),
  ('causeway_jb_to_sg', now() - interval '7 minutes', '{100,0,0,0, 0,0,0,100, 100,0,0,0, 0,0,0,100, 0,0,0,100}', '{0,3,0,3,3}'),
  ('causeway_jb_to_sg', now() - interval '40 minutes', '{0,0,0,100, 0,0,0,100, 0,0,0,100, 0,0,0,100, 0,0,0,100}', '{3,3,3,3,3}'),
  ('second_link_jb_to_sg', now() - interval '3 minutes', '{100,0,0,0, 0,0,0,100, 100,0,0,0, -1,-1,-1,-1, 0,0,0,100}', '{0,3,0,null,3}'),
  -- the readings stopped 17 minutes ago: still given, with that time, so the app fades it out by 20 minutes
  ('second_link_sg_to_jb', now() - interval '17 minutes', '{0,0,0,100, 0,0,0,100, 0,0,0,100, 0,0,0,0, 0,0,0,100}', '{3,3,3,0,3}'),
  ('second_link_sg_to_jb', now() - interval '22 minutes', '{0,0,0,100, 0,0,0,100, 0,0,0,0, 0,0,0,0, 0,0,0,100}', '{3,3,0,0,3}'),
  ('second_link_sg_to_jb', now() - interval '33 minutes', '{0,0,0,100, 0,0,0,100, 0,0,0,100, 0,0,0,100, 0,0,0,100}', '{3,3,3,3,3}'),
  ('causeway_sg_to_jb', now() - interval '2 minutes', '{0,0,0,100, 0,0,0,100, 0,0,0,100, 0,0,0,100, 0,0,0,100}', '{3,3,3,3,3}');
do $$
declare q jsonb := road_queue(); c jsonb := q->'trips'->'causeway_jb_to_sg';
begin
  -- km x 12 minutes. before: (0.5 x 1.44 + 0) / 2; bridge: ((0.35 x 1.13 + 0.53) + 0.53) / 2
  if (c->>'before')::numeric is distinct from 4.3 then raise exception 'before: %', c; end if;
  if (c->>'bridge')::numeric is distinct from 8.7 then raise exception 'bridge: %', c; end if;
  if (c->>'at')::timestamptz is distinct from date_trunc('second', now() - interval '2 minutes') then raise exception 'at: %', c; end if;
  -- a stretch that was not read is unknown, never clear; the other one still counts
  if q->'trips'->'second_link_jb_to_sg'->'bridge' is distinct from 'null'::jsonb then raise exception 'unread: %', q; end if;
  if (q->'trips'->'second_link_jb_to_sg'->>'before')::numeric is distinct from 0 then raise exception 'clear: %', q; end if;
  -- the newest reading and those up to 15 minutes before it: (1.47 + 0) / 2 km
  if (q->'trips'->'second_link_sg_to_jb'->>'bridge')::numeric is distinct from 8.8 then raise exception 'late reading: %', q; end if;
  if (q->'trips'->'second_link_sg_to_jb'->>'at')::timestamptz is distinct from date_trunc('second', now() - interval '17 minutes') then raise exception 'its time: %', q; end if;
  if q->'trips' ? 'causeway_sg_to_jb' then raise exception 'trip not meant for it: %', q; end if;
  if (q->>'rate')::numeric is distinct from 12 then raise exception 'rate: %', q; end if;
  -- the bridge was last read 21 minutes ago while the road before it was read 7 minutes ago: only that road counts
  insert into admin_road_reads (trip, at, mix, parts) values
    ('second_link_jb_to_sg', now() - interval '21 minutes', '{100,0,0,0, 0,0,0,100, 0,0,0,100, 0,0,0,100, 0,0,0,100}', '{0,3,3,3,3}');
  update admin_road_reads set at = now() - interval '7 minutes' where trip = 'second_link_jb_to_sg' and at > now() - interval '5 minutes';
  q := road_queue();
  if q->'trips'->'second_link_jb_to_sg'->'bridge' is distinct from 'null'::jsonb then raise exception 'an old bridge reading counts: %', q; end if;
  if (q->'trips'->'second_link_jb_to_sg'->>'before')::numeric is distinct from 0 then raise exception 'the other stretch: %', q; end if;
  -- the Second Link close-ups: the main map decides; a close-up only raises it to a short queue, half a km at most
  perform admin_save_close(now() - interval '4 minutes', '[{"trip":"second_link_jb_to_sg","place":"before","km":4},{"trip":"second_link_jb_to_sg","place":"bridge","km":2},{"trip":"second_link_sg_to_jb","place":"bridge","km":5}]');
  if (road_queue()->'trips'->'second_link_jb_to_sg'->>'before')::numeric is distinct from 6 then raise exception 'a close-up gives more than half a km: %', road_queue(); end if;
  c := road_queue()->'trips'->'causeway_jb_to_sg';
  if (c->>'before')::numeric is distinct from 4.3 or (c->>'bridge')::numeric is distinct from 8.7 then raise exception 'a Second Link close-up changes the Causeway: %', c; end if;
  update admin_road_close set at = now() + interval '4 minutes' where place = 'before';
  if (road_queue()->'trips'->'second_link_jb_to_sg'->>'before')::numeric is distinct from 0 then raise exception 'a close-up from the future counts: %', road_queue(); end if;
  update admin_road_close set at = now() - interval '4 minutes' where place = 'before';
  perform admin_save_close(now() - interval '2 minutes', '[{"trip":"second_link_jb_to_sg","place":"before","km":0.3}]');
  if (select count(*) from admin_road_close) <> 3 then raise exception 'more than the newest reading is kept, or a place not read now is lost'; end if;
  q := road_queue();
  if (q->'trips'->'second_link_jb_to_sg'->>'before')::numeric is distinct from 3.6 then raise exception 'a short queue is missed: %', q; end if;
  if q->'trips'->'second_link_jb_to_sg'->'bridge' is distinct from 'null'::jsonb then raise exception 'a close-up speaks where the main map was not read: %', q; end if;
  if (q->'trips'->'second_link_jb_to_sg'->>'at')::timestamptz is distinct from date_trunc('second', now() - interval '7 minutes') then raise exception 'not the main map''s time: %', q; end if;
  -- the main map's longer queue stays as it is, whatever the close-up says
  if (q->'trips'->'second_link_sg_to_jb'->>'bridge')::numeric is distinct from 8.8 then raise exception 'raised by a close-up: %', q; end if;
  update admin_road_close set km = 0 where trip = 'second_link_sg_to_jb';
  if (road_queue()->'trips'->'second_link_sg_to_jb'->>'bridge')::numeric is distinct from 8.8 then raise exception 'lowered by a close-up: %', road_queue(); end if;
  -- it fades from 10 minutes old (half at 15), and the limit follows the rate
  update admin_road_close set km = 0.4, at = now() - interval '15 minutes' where place = 'before';
  if (road_queue()->'trips'->'second_link_jb_to_sg'->>'before')::numeric is distinct from 2.4 then raise exception 'does not fade: %', road_queue(); end if;
  update admin_road_close set km = 4, at = now() - interval '2 minutes' where place = 'before';
  insert into app_config (key, value) values ('road_queue', '{"min_per_km": 20}');
  if (road_queue()->'trips'->'second_link_jb_to_sg'->>'before')::numeric is distinct from 10 then raise exception 'the limit is not half a km: %', road_queue(); end if;
  delete from app_config where key = 'road_queue';
  -- the hourly log asks without them, so nothing made from them is kept
  if (road_queue(false)->'trips'->'second_link_jb_to_sg'->>'before')::numeric is distinct from 0 or road_queue(false)->'trips'->'second_link_jb_to_sg'->'bridge' is distinct from 'null'::jsonb
    then raise exception 'the log sees the close-ups: %', road_queue(false); end if;
  -- "close": false leaves them out; so does an age over 20 minutes
  insert into app_config (key, value) values ('road_queue', '{"close": false}');
  if (road_queue()->'trips'->'second_link_jb_to_sg'->>'before')::numeric is distinct from 0 then raise exception 'close-ups cannot be switched off'; end if;
  delete from app_config where key = 'road_queue';
  update admin_road_close set at = now() - interval '21 minutes';
  if (road_queue()->'trips'->'second_link_jb_to_sg'->>'before')::numeric is distinct from 0 then raise exception 'an old close-up counts'; end if;
  -- a trip the main map has not read lately is left out, close-up or not
  update admin_road_close set at = now() - interval '1 minute';
  update admin_road_reads set at = at - interval '15 minutes' where trip = 'second_link_jb_to_sg';
  if road_queue()->'trips' ? 'second_link_jb_to_sg' then raise exception 'a close-up speaks alone: %', road_queue(); end if;
  update admin_road_reads set at = at + interval '15 minutes' where trip = 'second_link_jb_to_sg';
  delete from admin_road_close;
  -- the switch
  if build_snapshot()->'queue' is distinct from 'null'::jsonb then raise exception 'on without a switch'; end if;
  insert into app_config (key, value) values ('road_queue', '{"on": false, "min_per_km": 15}');
  if build_snapshot()->'queue' is distinct from 'null'::jsonb then raise exception 'on while switched off'; end if;
  if (road_queue()->>'rate')::numeric is distinct from 15 then raise exception 'the rate setting is ignored'; end if;
  if (road_queue()->'trips'->'causeway_jb_to_sg'->>'before')::numeric is distinct from 5.4 then raise exception 'the rate is not used'; end if;
  update admin_road_reads set at = at - interval '4 minutes' where trip = 'second_link_sg_to_jb';
  if road_queue()->'trips' ? 'second_link_sg_to_jb' then raise exception 'older than 20 minutes and still used'; end if;
  update app_config set value = '{"on": true, "min_per_km": "x"}' where key = 'road_queue';
  if (road_queue()->>'rate')::numeric is distinct from 12 then raise exception 'a bad rate is used'; end if;
  update app_config set value = '{"on": true, "min_per_km": 500}' where key = 'road_queue';
  if (road_queue()->>'rate')::numeric is distinct from 30 then raise exception 'the rate has no limit'; end if;
  if build_snapshot()->'queue'->'trips'->'causeway_jb_to_sg' is null then raise exception 'off while switched on'; end if;
  -- nothing read lately: still on (the camera can speak), with no trips
  delete from admin_road_reads;
  if build_snapshot()->'queue'->'trips' is distinct from '{}'::jsonb then raise exception 'empty: %', build_snapshot()->'queue'; end if;
  -- the trial log takes a row with either new time, and refuses one with neither
  perform log_answer_trial(jsonb_build_array(
    jsonb_build_object('trip', 'causeway_jb_to_sg', 'mode', 'car', 'hour', date_trunc('hour', now()), 'without', 30, 'with_queue', 45),
    jsonb_build_object('trip', 'causeway_jb_to_sg', 'mode', 'moto', 'hour', date_trunc('hour', now()), 'without', 20, 'with_flow', 25),
    jsonb_build_object('trip', 'second_link_jb_to_sg', 'mode', 'car', 'hour', date_trunc('hour', now()), 'without', 20)));
  if (select count(*) from answer_trial where hour = date_trunc('hour', now())) <> 2 then raise exception 'trial rows'; end if;
  if (select with_queue from answer_trial where mode = 'car' and hour = date_trunc('hour', now())) is distinct from 45 then raise exception 'with_queue'; end if;
  if has_function_privilege('anon', 'public.road_queue(boolean)', 'execute') then raise exception 'anon can call road_queue'; end if;
  if not has_function_privilege('service_role', 'public.road_queue(boolean)', 'execute') then raise exception 'the Worker cannot call road_queue'; end if;
end $$;
