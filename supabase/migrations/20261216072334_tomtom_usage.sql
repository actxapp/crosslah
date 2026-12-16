-- Daily count of TomTom calls made for visitors. Only the count is stored, never TomTom's results (TomTom T&C 11.4).
create table public.tomtom_usage (day date primary key, calls int not null default 0);
alter table public.tomtom_usage enable row level security;
revoke all on public.tomtom_usage from anon, authenticated;

-- Takes one call from today's allowance (Singapore day); false once the cap is reached. Service role only.
create or replace function public.tomtom_take(p_cap int)
 returns boolean
 language sql
 security definer
 set search_path to 'public', 'pg_temp'
as $$
  insert into tomtom_usage as u (day, calls) values ((now() at time zone 'Asia/Singapore')::date, 1)
  on conflict (day) do update set calls = u.calls + 1 where u.calls < p_cap
  returning true
$$;
revoke execute on function public.tomtom_take(int) from public, anon, authenticated;
