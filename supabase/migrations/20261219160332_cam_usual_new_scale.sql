-- The Worker now keeps vehicles from a DETR score of 0.3, not 0.5 (vision.ts MIN_SCORE), which counts about 1.5x
-- more in the same frame. A usual built partly from the old, lower counts would make ordinary traffic look queued,
-- so the usual uses only counts from 21 Dec 2026 (Singapore), after the change is live.
create or replace function public.cam_usual()
 returns table (cam text, dir text, hr int, med real, days int)
 language sql
 stable
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
  with x as (
    select c.cam, d.dir, extract(hour from c.at at time zone 'Asia/Singapore')::int as hr,
           (c.at at time zone 'Asia/Singapore')::date as day, d.n
    from cam_counts c
    cross join lateral (values ('jb', c.jb), ('sg', c.sg)) as d(dir, n)
    where c.at > now() - interval '14 days' and c.at >= timestamptz '2026-12-21 00:00+08' and d.n is not null
  )
  select cam, dir, hr, percentile_cont(0.5) within group (order by n)::real, count(distinct day)::int
  from x group by cam, dir, hr
$function$;
revoke execute on function public.cam_usual() from public, anon, authenticated;
grant execute on function public.cam_usual() to service_role;
