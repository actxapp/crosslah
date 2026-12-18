-- Camera counts keep each vehicle's rough position and type instead of a 4x4 grid, so each direction's lanes can be
-- drawn to follow the road (workers/edge/src/lanes.ts) and redrawn later. Still no image is kept.
-- v: x, y, type triples; x and y on a 0-1000 scale of the frame; type 0 car, 1 lorry, 2 bus, 3 motorbike.
-- No people: the Worker turns a rider into their motorbike and drops anyone else before sending.
-- total: the vehicles in v.
-- The rows stored so far are dropped: their grid cells were placed with the wrong box scale.
delete from public.cam_counts;
alter table public.cam_counts drop column grid;
alter table public.cam_counts add column v smallint[] not null default '{}'
  check (cardinality(v) <= 900 and cardinality(v) % 3 = 0);
alter table public.cam_counts alter column v drop default;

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
        insert into cam_counts (cam, at, total, v)
        values (r->>'cam', (r->>'at')::timestamptz, least(greatest((r->>'total')::int, 0), 500),
                array(select least(greatest(x::int, 0), 1000)::smallint from jsonb_array_elements_text(r->'v') with ordinality t(x, n) order by n))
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
