-- Camera counts by direction for the driving estimate (docs/superpowers/specs/2026-12-18-source-weighting-design.md).
-- jb / sg: cars, lorries and buses in the lanes towards Johor / towards Singapore (workers/edge/src/lanes.ts);
-- motorbikes keep to their own lanes and are left out. Rows from before this change keep nulls and are not used.
alter table public.cam_counts
  add column jb smallint check (jb between 0 and 500),
  add column sg smallint check (sg between 0 and 500);

create or replace function public.ingest_cam_counts(p jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare r jsonb;
begin
  for r in select * from jsonb_array_elements(coalesce(p, '[]')) loop
    if (r->>'cam') ~ '^[0-9]{4}$'
       and jsonb_typeof(r->'total') = 'number'
       and jsonb_typeof(r->'at') = 'string' and (r->>'at') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
       and jsonb_typeof(r->'v') = 'array' and jsonb_array_length(r->'v') <= 900 and jsonb_array_length(r->'v') % 3 = 0 then
      begin -- one bad row is skipped, not the whole minute
        insert into cam_counts (cam, at, total, v, jb, sg)
        values (r->>'cam', (r->>'at')::timestamptz, least(greatest((r->>'total')::int, 0), 500),
                array(select least(greatest(x::int, 0), 1000)::smallint from jsonb_array_elements_text(r->'v') with ordinality t(x, n) order by n),
                case when jsonb_typeof(r->'jb') = 'number' then least(greatest(round((r->>'jb')::numeric), 0), 500)::smallint end,
                case when jsonb_typeof(r->'sg') = 'number' then least(greatest(round((r->>'sg')::numeric), 0), 500)::smallint end)
        on conflict (cam, at) do nothing;
      exception when invalid_datetime_format or datetime_field_overflow or invalid_text_representation or numeric_value_out_of_range then
        null;
      end;
    end if;
  end loop;
  delete from cam_counts where at < now() - interval '8 weeks';
end $function$;
revoke execute on function public.ingest_cam_counts(jsonb) from public, anon, authenticated;
grant execute on function public.ingest_cam_counts(jsonb) to service_role;

-- The usual count per camera direction and Singapore hour of the day: the median over the last 14 days, with how many
-- days had counts at that hour (the app uses a camera only from 7 days).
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
    where c.at > now() - interval '14 days' and d.n is not null
  )
  select cam, dir, hr, percentile_cont(0.5) within group (order by n)::real, count(distinct day)::int
  from x group by cam, dir, hr
$function$;
revoke execute on function public.cam_usual() from public, anon, authenticated;
grant execute on function public.cam_usual() to service_role;
