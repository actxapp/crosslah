-- The public key (the anon role) can call only the two functions meant for it, and a function added later starts
-- private. Run inside a transaction that is rolled back.
do $$
declare open_to text;
begin
  -- event triggers cannot be called at all, so one that Supabase adds itself does not count
  select string_agg(distinct p.proname, ', ' order by p.proname) into open_to
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace, unnest(array['anon', 'authenticated']) r
  where n.nspname = 'public' and p.prorettype <> 'event_trigger'::regtype and has_function_privilege(r, p.oid, 'execute');
  if open_to is distinct from 'ingest_visits, retire_anon_id' then raise exception 'anon can call: %', open_to; end if;
end $$;

create function public.added_later() returns int language sql as 'select 1';
create schema added_later;
create function added_later.elsewhere() returns int language sql as 'select 1';
do $$
begin
  if has_function_privilege('anon', 'public.added_later()', 'execute') or has_function_privilege('authenticated', 'public.added_later()', 'execute') then
    raise exception 'a new function is open to anon';
  end if;
  if has_function_privilege('anon', 'added_later.elsewhere()', 'execute') then raise exception 'a new function outside public is open to anon'; end if;
end $$;
