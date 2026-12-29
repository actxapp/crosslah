-- v1.7.0: run inside a transaction on a database with every migration (begin; \i this; rollback;). Raises on a failure.
do $$
declare d jsonb; x jsonb; hist jsonb; kinds int[];
  y date := (sg_now()::date - 1);
begin
  -- the four kinds, the same dates as apps/web/src/lib/daykind.test.ts
  update app_config set value = '{"public": [{"date": "2026-12-25", "country": "SG"}, {"date": "2027-01-01", "country": "SG"}, {"date": "2027-01-22", "country": "MY-JHR"}, {"date": "2027-02-06", "country": "SG"}, {"date": "2027-02-07", "country": "SG"}, {"date": "2027-02-08", "country": "SG"}, {"date": "2027-03-10", "country": "SG"}, {"date": "2027-03-11", "country": "MY-JHR"}, {"date": "2027-03-23", "country": "MY-JHR"}]}' where key = 'holidays';
  select array_agg(q.kind order by q.d) into kinds from day_kinds(array['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04']::date[]) q;
  if kinds <> array[1, 2, 2, 3, 0, 1, 2, 2, 3, 0] then raise exception 'kinds, Christmas and New Year: %', kinds; end if;
  select array_agg(q.kind order by q.d) into kinds from day_kinds(array['2027-02-07', '2027-02-08', '2027-03-09', '2027-03-10', '2027-03-11', '2027-03-23']::date[]) q;
  if kinds <> array[2, 3, 1, 2, 3, 3] then raise exception 'kinds, other breaks: %', kinds; end if;
  if (select array_agg(q.d) from day_kinds(array['2026-12-25', '2026-12-26', '2026-12-27']::date[]) q where q.skip) <> array['2026-12-26'::date] then raise exception 'skip days'; end if;

  -- no holidays from here, so only the weekday decides; yesterday is left out
  update app_config set value = '{"public": []}' where key = 'holidays';
  update app_config set value = to_jsonb(array['2027-02-30', 'soon', y::text]) where key = 'skip_days'; -- a typo is passed over, not an error
  update app_config set value = '"on"' where key = 'road_parts';
  if not found then insert into app_config values ('road_parts', '"on"'); end if;
  delete from admin_road_reads; delete from forecast_hourly;
  -- 28 whole days at 1.5 (slow), the bridge clear, the second checkpoint unread; today and the skipped day jammed all over
  insert into admin_road_reads (trip, at, mix, parts)
  select 'causeway_jb_to_sg', g at time zone 'Asia/Singapore', array_fill(-1::smallint, array[20]), case when g::date >= y then array[3, 3, 3, 3, 3]::real[] else array[1.5, 3, 0.1, 'NaN', 3]::real[] end
  from generate_series((y - 28)::timestamp, sg_now(), interval '30 minutes') g;
  select doc into d from road_kind_usuals(array['causeway_jb_to_sg', 'second_link_jb_to_sg']);
  if (select count(*) from road_kind_usuals(array['causeway_jb_to_sg', 'second_link_jb_to_sg'])) <> 1 then raise exception 'a trip without readings has a row'; end if;
  if (select sum((e.value->>0)::int) from jsonb_each(d->'days') e) <> 28 then raise exception 'days: %', d->'days'; end if;
  if (d->'days'->'work'->>2)::date >= y then raise exception 'the skipped day or today is counted'; end if;
  if jsonb_array_length(d->'cells') <> 96 then raise exception 'cells: %', jsonb_array_length(d->'cells'); end if;
  if exists (select 1 from jsonb_array_elements(d->'cells') c where c->>2 <> '2' or c->>3 <> '0' or c->'4' is not null and jsonb_typeof(c->4) <> 'null' or (c->>5)::int < 3) then raise exception 'levels: %', d->'cells'->0; end if;
  -- a day with under 12 hours is not a whole day
  delete from admin_road_reads where (at at time zone 'Asia/Singapore')::date = y - 1 and extract(hour from at at time zone 'Asia/Singapore') >= 11;
  if (select sum((e.value->>0)::int) from road_kind_usuals(array['causeway_jb_to_sg']) u, jsonb_each(u.doc->'days') e) <> 27 then raise exception 'a part day counts as whole'; end if;

  -- the hourly log: a bad row is skipped, the same hour twice keeps the last, old rows go
  insert into forecast_hourly (trip, mode, hour, minutes) values ('causeway_jb_to_sg', 'car', date_trunc('hour', now()) - interval '121 days', 9);
  perform log_forecasts(jsonb_build_array(
    jsonb_build_object('trip', 'causeway_jb_to_sg', 'mode', 'car', 'hour', date_trunc('hour', now()), 'minutes', 50, 'usual', 40, 'f1', 48, 'f2', 46, 'f3', null),
    jsonb_build_object('trip', 'nowhere', 'mode', 'car', 'hour', date_trunc('hour', now()), 'minutes', 50),
    jsonb_build_object('trip', 'causeway_jb_to_sg', 'mode', 'car', 'hour', date_trunc('hour', now()), 'minutes', 0),
    jsonb_build_object('trip', 'causeway_jb_to_sg', 'mode', 'car', 'hour', date_trunc('hour', now()), 'minutes', 60, 'usual', 40, 'f1', 58, 'f2', 46, 'f3', null)));
  if (select count(*) from forecast_hourly) <> 1 or (select minutes from forecast_hourly) <> 60 or (select f1 from forecast_hourly) <> 58 then raise exception 'log_forecasts: %', (select jsonb_agg(to_jsonb(f)) from forecast_hourly f); end if;

  -- the averages per kind: 28 days at 30 min, the skipped day at 200, today at 100
  delete from forecast_hourly;
  insert into forecast_hourly (trip, mode, hour, minutes, usual, f1, f2, f3)
  select 'causeway_jb_to_sg', 'car', g at time zone 'Asia/Singapore', case when g::date = y then 200 when g::date > y then 100 else 30 end, 20, 25, 35, null
  from generate_series((y - 28)::timestamp, date_trunc('hour', sg_now()), interval '1 hour') g;
  select doc->'car' into x from shown_kind_usuals(array['causeway_jb_to_sg']);
  if jsonb_array_length(x) <> 96 or exists (select 1 from jsonb_array_elements(x) c where (c->>2)::numeric <> 30 or (c->>3)::int < 3) then raise exception 'shown_kind_usuals: %', x->0; end if;
  if (select forecast from forecast_scores(20) s where s.mode = 'car' and s.ahead = 1) is null or (select count(*) from forecast_scores(20)) <> 2 then raise exception 'forecast_scores'; end if;

  -- the history file: the new fields, only 8 dates of times, and the old fields still there
  select b.doc::jsonb into hist from build_histories(array['causeway_jb_to_sg']) b where b.journey = 'causeway_jb_to_sg';
  if hist->'kinds'->'cells' is null or jsonb_array_length(hist->'usual_kinds'->'car') <> 96 then raise exception 'history: %', left(hist::text, 300); end if;
  if (select count(distinct (to_timestamp((c->>0)::bigint) at time zone 'Asia/Singapore')::date) from jsonb_array_elements(hist->'shown'->'car') c) <> 8 then raise exception 'shown days'; end if;
  if not (hist ?& array['journey', 'total', 'typical', 'ciq', 'ciq_typical', 'past', 'roads']) then raise exception 'an old field is gone'; end if;
  select b.doc::jsonb into hist from build_histories(array['second_link_jb_to_sg']) b;
  if hist->'shown' <> '{}' or hist->'usual_kinds' <> '{}' then raise exception 'empty trip: %', hist->'shown'; end if;
  update app_config set value = '"off"' where key = 'road_parts';
  if (select jsonb_typeof(b.doc::jsonb->'kinds') from build_histories(array['causeway_jb_to_sg']) b) <> 'null' then raise exception 'road kinds published with the switch off'; end if;

  -- nobody but the Worker
  begin
    if has_function_privilege('anon', 'day_kinds(date[])', 'execute') or has_function_privilege('anon', 'log_forecasts(jsonb)', 'execute')
      or has_function_privilege('authenticated', 'road_kind_usuals(text[])', 'execute') or has_function_privilege('anon', 'shown_kind_usuals(text[])', 'execute')
      or has_function_privilege('anon', 'forecast_scores(int)', 'execute') or has_table_privilege('anon', 'forecast_hourly', 'select')
      or has_function_privilege('anon', 'build_histories(text[])', 'execute') then raise exception 'open to the public key'; end if;
    if not has_function_privilege('service_role', 'log_forecasts(jsonb)', 'execute') then raise exception 'closed to the Worker'; end if;
  end;
end $$;
