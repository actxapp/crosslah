-- v1.6.2: the published JSON is no longer readable straight from Supabase. Browsers get it only through
-- crosslah.app/data (the Worker: crosslah pages only, rate-limited); the Worker and the admin dashboard read it with
-- the service key. No storage.objects policies exist, so only service_role can read the bucket.
-- Supersedes `public = true` in 20261212144640_publish_storage.sql.
update storage.buckets set public = false where id = 'data';
