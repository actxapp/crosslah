-- Vehicle counts from the LTA checkpoint camera frames (Workers AI object detection in the edge Worker).
-- Only counts per 4x4 grid cell are kept, never the image. Phase 1: calibration (which cells are which direction's
-- lanes) before the counts move any crossing time. Kept 8 weeks.
create table public.cam_counts (
  cam text not null,
  at timestamptz not null,
  total smallint not null check (total between 0 and 500),
  grid smallint[] not null check (cardinality(grid) = 16),
  primary key (cam, at)
);
alter table public.cam_counts enable row level security;
revoke all on public.cam_counts from anon, authenticated;
create index cam_counts_at on public.cam_counts (at);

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
       and jsonb_typeof(r->'grid') = 'array' and jsonb_array_length(r->'grid') = 16 then
      begin -- one bad row is skipped, not the whole minute
        insert into cam_counts (cam, at, total, grid)
        values (r->>'cam', (r->>'at')::timestamptz, least(greatest((r->>'total')::int, 0), 500),
                array(select least(greatest(x::int, 0), 500)::smallint from jsonb_array_elements_text(r->'grid') x))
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
