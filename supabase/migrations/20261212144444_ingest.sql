-- Sessions (issued by the Worker after Turnstile) and the single public write door.

create or replace function create_session(p_token_hash text, p_ttl_hours int default 24)
returns timestamptz
language plpgsql security definer set search_path = public as $$
declare exp timestamptz := now() + make_interval(hours => least(greatest(p_ttl_hours, 1), 24));
begin
  if p_token_hash !~ '^[0-9a-f]{64}$' then raise exception 'bad hash'; end if;
  insert into sessions (token_hash, expires_at) values (p_token_hash, exp);
  return exp;
end $$;
revoke all on function create_session(text, int) from public, anon, authenticated;
grant execute on function create_session(text, int) to service_role;

-- batch: [{id, anon, zone, op: enter|seen|exit, at: epoch_ms, spd?: walking|vehicle|unknown, acc?: 0..3}]
-- Any other key (lat, lng, ip, ...) rejects the whole batch.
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
  -- strict shape check first: nothing is written if any item has unknown keys
  if exists (
    select 1 from jsonb_array_elements(batch) x
    where jsonb_typeof(x) <> 'object'
       or exists (select 1 from jsonb_object_keys(x) k where k <> all (allowed))
  ) then
    return jsonb_build_object('ok', false, 'error', 'unexpected_fields');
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
    if v_id is null or v_anon is null or v_op not in ('enter', 'seen', 'exit')
       or v_at < now() - interval '6 hours' or v_at > now() + interval '2 minutes'
       or v_spd not in ('walking', 'vehicle', 'unknown')
       or (v_acc is not null and v_acc not between 0 and 3)
       or not exists (select 1 from places where id = v_zone union all select 1 from stops where id = v_zone) then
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
revoke all on function ingest_visits(text, jsonb) from public;
grant execute on function ingest_visits(text, jsonb) to anon, authenticated, service_role;
