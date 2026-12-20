-- Watch-only: moments when LTA says a checkpoint is jammed and what the cameras saw there, to check (after 23 and
-- 25 Dec 2026) whether the cameras may ever turn an LTA jam down. Nothing reads this to change a crossing time.
-- LTA and camera figures only (TomTom results are never stored). One row per trip and checkpoint side every 5 minutes
-- while LTA or a camera sees a jam there. Kept 30 days.
create table public.jam_checks (
  at timestamptz not null,
  trip text not null check (trip in ('causeway_sg_to_jb', 'causeway_jb_to_sg', 'second_link_sg_to_jb', 'second_link_jb_to_sg')),
  side text not null check (side in ('sg', 'jb')),
  lta_raw smallint not null check (lta_raw between 0 and 2),  -- LTA's jam level, every report counted as new
  lta smallint not null check (lta between 0 and 2),          -- the level the app uses (old reports faded, live signs)
  age_min smallint check (age_min between 0 and 10080),       -- newest LTA report on this side, minutes since posted
  crawl real check (crawl between 0 and 1),                   -- share of the SG half of the bridge under 20 km/h
  slow_km real check (slow_km between 0 and 100),             -- slow roads into the SG checkpoint
  road_min real check (road_min between 0 and 600),           -- LTA's expressway time to the SG checkpoint (SG → JB)
  cam_ratio real check (cam_ratio between 0 and 100),         -- camera vehicles now / usual (null: cannot judge yet)
  cam_min smallint check (cam_min between 0 and 600),         -- minutes of the queue a camera sees there (0: none)
  bikes smallint check (bikes between 0 and 500),             -- motorbikes this way across the crossing's cameras
  primary key (trip, side, at)
);
alter table public.jam_checks enable row level security;
revoke all on public.jam_checks from anon, authenticated;
create index jam_checks_at on public.jam_checks (at);

create or replace function public.log_jam_checks(p jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare r jsonb;
begin
  for r in select * from jsonb_array_elements(coalesce(p, '[]')) loop
    begin -- one bad row is skipped, not the whole run
      insert into jam_checks (at, trip, side, lta_raw, lta, age_min, crawl, slow_km, road_min, cam_ratio, cam_min, bikes)
      values ((r->>'at')::timestamptz, r->>'trip', r->>'side', (r->>'lta_raw')::smallint, (r->>'lta')::smallint,
              (r->>'age_min')::smallint, (r->>'crawl')::real, (r->>'slow_km')::real, (r->>'road_min')::real, (r->>'cam_ratio')::real,
              (r->>'cam_min')::smallint, (r->>'bikes')::smallint)
      on conflict (trip, side, at) do nothing;
    exception when invalid_datetime_format or datetime_field_overflow or invalid_text_representation
              or numeric_value_out_of_range or check_violation or not_null_violation then
      raise warning 'jam_checks row skipped (%): %', sqlerrm, r;
    end;
  end loop;
  delete from jam_checks where at < now() - interval '30 days';
end $function$;
revoke execute on function public.log_jam_checks(jsonb) from public, anon, authenticated;
grant execute on function public.log_jam_checks(jsonb) to service_role;
