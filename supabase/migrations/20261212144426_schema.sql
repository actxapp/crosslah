-- BorderPulse schema. Network (reference) tables, privacy-minimal visits, derived live/rollup tables.
-- Every table has RLS enabled and NO policies for anon/authenticated: the only door is ingest_visits().

create extension if not exists pg_cron;

-- ---------- network (seeded, verified=false) ----------
create table places (
  id text primary key,
  kind text not null,
  country text not null,
  direction text not null default 'both',
  crossing text,
  tier smallint not null default 2 check (tier in (1, 2)),
  lat double precision not null,           -- infrastructure position, not user data
  lng double precision not null,
  typical_dwell_min real not null default 8,
  name jsonb not null,
  geom jsonb not null,                      -- GeoJSON polygon (client-side geofence)
  source text,
  verified boolean not null default false
);

create table stops (
  id text primary key,
  place_id text not null references places(id),
  role text not null,
  direction text not null default 'both',
  tier smallint not null default 2 check (tier in (1, 2)),   -- editable per stop
  lta_code text,
  lat double precision not null,
  lng double precision not null,
  radius_m smallint not null default 50 check (radius_m between 30 and 80),
  name jsonb not null,
  geom jsonb not null,
  verified boolean not null default false,
  notes text
);

create table routes (
  id text primary key,
  operator text not null,
  crossing text not null,
  kind text not null check (kind in ('cross_border', 'connector')),
  sg_end text references stops(id),
  my_end text references stops(id),
  headway_peak_min smallint,
  headway_off_min smallint,
  first_bus text,
  last_bus text,
  peak_only boolean not null default false,
  color text,
  verified boolean not null default false,
  notes text
);

create table route_patterns (
  id text primary key,
  route_id text not null references routes(id),
  direction text not null check (direction in ('sg_to_jb', 'jb_to_sg')),
  variant text not null default 'default',
  time_rule jsonb,                          -- {when:[{dow,from,to}], share, label}
  calls jsonb not null                      -- [{z, role, ride}]
);

create table shared_queues (
  id text primary key,
  stop_id text not null references stops(id),
  direction text not null,
  routes text[] not null,
  name jsonb not null
);

create table transfers (
  from_zone text not null,
  to_zone text not null,
  walk_min real not null,
  primary key (from_zone, to_zone)
);

create table areas (
  id text primary key,
  side text not null,
  name jsonb not null,
  stops text[] not null
);

create table journey_options (
  id text primary key,
  direction text not null,
  from_area text not null references areas(id),
  to_area text not null references areas(id),
  crossing text not null,
  routes text[] not null,
  board_stop text not null,
  alight_stop text not null,
  legs jsonb not null,
  headline text unique                      -- e.g. causeway_sg_to_jb (7-day history)
);

create table cameras (
  id text primary key,
  crossing text not null,
  lat double precision not null,
  lng double precision not null,
  name jsonb not null,
  views jsonb not null,
  notes text
);

create table app_config (
  key text primary key,
  value jsonb not null
);

-- all zones a device can be "in"
create view zones with (security_invoker = true) as
  select id, kind, tier, typical_dwell_min, crossing, direction, null::text as place_id from places
  union all
  select s.id, 'stop:' || s.role, s.tier, greatest(4, p.typical_dwell_min * 0.6), p.crossing, s.direction, s.place_id
  from stops s join places p on p.id = s.place_id;

-- ---------- sessions & visits (personal-data minimal) ----------
create table sessions (
  token_hash text primary key,              -- sha256 hex of the token; raw token never stored
  expires_at timestamptz not null,
  window_start timestamptz not null default now(),
  window_calls int not null default 0
);

create table visits (
  id uuid primary key,                      -- generated on device
  anon_id uuid not null,                    -- rotates every 24h on device
  zone_id text not null,
  entered_at timestamptz not null,
  last_seen_at timestamptz not null,
  exited_at timestamptz,
  exit_speed_bucket text check (exit_speed_bucket in ('walking', 'vehicle', 'unknown')),
  accuracy_bucket smallint check (accuracy_bucket between 0 and 3)   -- 0:<=15m 1:<=30m 2:<=50m 3:<=75m
);
create index visits_zone_open on visits (zone_id, last_seen_at) where exited_at is null;
create index visits_zone_exit on visits (zone_id, exited_at);
create index visits_anon on visits (anon_id, entered_at);
create index visits_entered on visits (entered_at);

-- ---------- derived ----------
create table zone_live (
  zone_id text primary key,
  computed_at timestamptz not null,
  active int,                               -- null when below k
  dwell_p50 real,
  dwell_p80 real,
  n_exits int not null default 0,
  level smallint,                           -- 1..5 vs weekday+hour baseline
  baseline_active real,
  trend smallint,                           -- -1/0/1
  suppressed boolean not null default false
);

create table stop_live (
  stop_id text primary key,
  computed_at timestamptz not null,
  waiting int,
  level smallint,
  typical_wait_min real,
  n_samples int not null default 0,
  last_departure_at timestamptz,
  last_departure_route text,
  suppressed boolean not null default false
);

create table bus_departures (
  id bigint generated always as identity primary key,
  stop_id text not null,
  departed_at timestamptz not null,
  n_devices int not null,
  route_guess text,
  unique (stop_id, departed_at)
);

create table journey_live (
  option_id text primary key references journey_options(id),
  computed_at timestamptz not null,
  total_min real,
  legs jsonb not null,
  confidence text not null,
  reports int not null,
  sources text[] not null,
  reason jsonb
);

create table journey_samples (               -- per-minute headline totals, 48h
  journey text not null,
  at timestamptz not null,
  total_min real not null,
  primary key (journey, at)
);

create table hourly_rollups (                -- per zone (incl. stops), kept 2 years
  zone_id text not null,
  hour timestamptz not null,
  active_avg real not null,
  dwell_p50 real,
  dwell_p80 real,
  n_exits int not null,
  primary key (zone_id, hour)
);

create table journey_hourly (
  journey text not null,
  hour timestamptz not null,
  total_p50 real not null,
  primary key (journey, hour)
);

create table zone_baseline (
  zone_id text not null,
  dow smallint not null,                    -- 0=Sun, Asia/Singapore
  hour smallint not null,
  active_p50 real,
  dwell_p50 real,
  samples int not null,
  primary key (zone_id, dow, hour)
);

create table journey_baseline (
  journey text not null,
  dow smallint not null,
  hour smallint not null,
  total_p50 real not null,
  primary key (journey, dow, hour)
);

-- ---------- lock down ----------
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
revoke all on public.zones from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated, public;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
