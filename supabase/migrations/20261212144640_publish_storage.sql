-- Published JSON lives in a public Supabase Storage bucket (no R2). Only the Worker (service role) writes to it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('data', 'data', true, 2097152, array['application/json'])
on conflict (id) do update set public = true;

-- network.json / routes.json are re-published only when the seed version changes
create or replace function network_publish_needed() returns text
language sql stable security definer set search_path = public as $$
  select v.value #>> '{}' from app_config v
  where v.key = 'network_version'
    and v.value is distinct from (select value from app_config where key = 'network_published_version')
$$;
create or replace function mark_network_published(p_version text) returns void
language sql security definer set search_path = public as $$
  insert into app_config (key, value) values ('network_published_version', to_jsonb(p_version))
  on conflict (key) do update set value = excluded.value;
$$;
revoke all on function network_publish_needed() from public, anon, authenticated;
revoke all on function mark_network_published(text) from public, anon, authenticated;
grant execute on function network_publish_needed() to service_role;
grant execute on function mark_network_published(text) to service_role;
