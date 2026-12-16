-- pg_cron schedules (UTC). Aggregation lives in SQL; the Worker only copies results to Supabase Storage.
select cron.schedule('bp_zone_live',   '* * * * *',   $$select refresh_zone_live(); select estimate_journeys();$$);
select cron.schedule('bp_stop_live',   '*/3 * * * *', $$select refresh_stop_live();$$);
select cron.schedule('bp_rollup',      '2 * * * *',   $$select rollup_hour();$$);
select cron.schedule('bp_baselines',   '10 19 * * *', $$select refresh_baselines();$$);   -- 03:10 SGT
select cron.schedule('bp_purge',       '*/15 * * * *', $$select purge_old();$$);           -- visits > 48h deleted
select cron.schedule('bp_cron_log',    '30 3 * * *',  $$delete from cron.job_run_details where end_time < now() - interval '2 days';$$);
