-- Usage counts, rating totals and anonymous feedback (v1.0.6).
-- Nothing here identifies anyone: counts are plain daily totals with no ID or IP, ratings are only totals, and a
-- feedback message is stored without its rating, IP or any ID, and deleted after 2 months.

-- Daily totals: (Singapore day, metric, key) -> count. e.g. ('2026-12-17','people',''), ('2026-12-17','lang','zh').
create table public.usage_daily (
  day date not null,
  metric text not null check (length(metric) between 1 and 32),
  key text not null default '' check (length(key) <= 32),
  n int not null default 0,
  primary key (day, metric, key)
);
alter table public.usage_daily enable row level security;
revoke all on public.usage_daily from anon, authenticated;

-- How people rate crosslah, as running totals only (never linked to a message).
create table public.rating_totals (
  face smallint primary key check (face between 1 and 4), -- 1 not good, 2 okay, 3 good, 4 great
  n bigint not null default 0
);
alter table public.rating_totals enable row level security;
revoke all on public.rating_totals from anon, authenticated;

create table public.feedback (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  topic text not null check (topic in ('times', 'broken', 'idea', 'praise', 'other')),
  body text not null check (length(body) between 1 and 1000),
  app_version text check (length(app_version) <= 40),
  lang text check (lang in ('en', 'ms', 'zh', 'ta')),
  screen text check (length(screen) <= 40)
);
create index feedback_created on public.feedback (created_at);
alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;

-- Adds 1 to each [metric, key] pair for today (Singapore). The Worker whitelists the values. Service role only.
create or replace function public.count_usage(p_items jsonb)
 returns void
 language sql
 security definer
 set search_path to 'public', 'pg_temp'
as $$
  insert into usage_daily as u (day, metric, key, n)
  select (now() at time zone 'Asia/Singapore')::date, left(i->>0, 32), left(coalesce(i->>1, ''), 32), count(*)
  from jsonb_array_elements(p_items) i
  where jsonb_typeof(p_items) = 'array' and coalesce(i->>0, '') <> ''
  group by 2, 3
  on conflict (day, metric, key) do update set n = u.n + excluded.n
$$;
revoke execute on function public.count_usage(jsonb) from public, anon, authenticated;

-- One feedback: the message (if any) into feedback, the face (if any) into rating_totals, separately. Service role only.
create or replace function public.submit_feedback(p_topic text, p_body text, p_rating smallint, p_version text, p_lang text, p_screen text)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $$
begin
  if p_rating is not null then
    insert into rating_totals as r (face, n) values (p_rating, 1) on conflict (face) do update set n = r.n + 1;
  end if;
  if coalesce(btrim(p_body), '') <> '' then
    insert into feedback (topic, body, app_version, lang, screen) values (p_topic, btrim(p_body), p_version, p_lang, p_screen);
  end if;
end;
$$;
revoke execute on function public.submit_feedback(text, text, smallint, text, text, text) from public, anon, authenticated;

-- The two public numbers on Now, published each minute as community.json:
-- people who opened crosslah today (one per phone per day) and phones that shared a checkpoint wait today.
-- 1-4 sharing phones is published as -1 ("a few") so a small number never points at anyone.
create or replace function public.build_community()
 returns json
 language sql
 stable
 security definer
 set search_path to 'public', 'pg_temp'
as $$
  with d as (select (now() at time zone 'Asia/Singapore')::date as day),
  s as (select count(distinct anon_id) as n from visits, d where entered_at >= (d.day::timestamp at time zone 'Asia/Singapore'))
  select json_build_object(
    'generated_at', now(),
    'people_today', coalesce((select u.n from usage_daily u, d where u.day = d.day and u.metric = 'people' and u.key = ''), 0),
    'shared_today', (select case when n between 1 and 4 then -1 else n end from s)
  )
$$;
revoke execute on function public.build_community() from public, anon, authenticated;

create or replace function public.purge_old()
 returns void
 language sql
 security definer
 set search_path to 'public'
as $$
  delete from visits where entered_at < now() - interval '48 hours';
  delete from sessions where expires_at < now() - interval '1 hour';
  delete from journey_samples where at < now() - interval '48 hours';
  delete from bus_departures where departed_at < now() - interval '48 hours';
  delete from hourly_rollups where hour < now() - interval '2 years';
  delete from journey_hourly where hour < now() - interval '2 years';
  delete from retired_ids where retired_at < now() - interval '7 days';
  delete from road_samples where at < now() - interval '48 hours';
  delete from road_hourly where hour < now() - interval '2 years';
  delete from bus_load where at < now() - interval '48 hours';
  delete from mrt_crowd where at < now() - interval '48 hours';
  delete from feedback where created_at < now() - interval '2 months';
  delete from usage_daily where day < (now() at time zone 'Asia/Singapore')::date - interval '2 years';
$$;
