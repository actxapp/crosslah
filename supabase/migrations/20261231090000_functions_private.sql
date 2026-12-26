-- A new function starts private. Postgres lets everyone (PUBLIC) call a new function unless told otherwise, and that
-- built-in grant is not removed by a default set for one schema, as 20261212144426_schema.sql does. So until now a
-- migration that forgot its "revoke ... from public" line would have opened the function to the public key.
-- Existing functions are not changed. A function the app calls with the public key needs its own
-- "grant execute ... to anon", as ingest_visits and retire_anon_id have; one the Worker calls needs
-- "grant execute ... to service_role".
alter default privileges revoke execute on functions from public;
