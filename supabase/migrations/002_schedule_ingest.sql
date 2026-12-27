-- Runs the ingest-wu Edge Function every 5 minutes, and prunes old rows nightly.
-- Run AFTER the function is deployed. Before running, replace the two placeholders:
--   <PROJECT_REF>  the id in your project URL: https://<PROJECT_REF>.supabase.co
--   <CRON_SECRET>  the same CRON_SECRET you saved in the Edge Function secrets
-- They're stored in Supabase Vault so they don't sit in the job definition.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('https://<PROJECT_REF>.supabase.co', 'project_url');
select vault.create_secret('<CRON_SECRET>', 'cron_secret');

select cron.schedule(
  'ingest-wu-every-5-min',
  '*/5 * * * *',
  $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
               || '/functions/v1/ingest-wu',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body    := '{}'::jsonb
  );
  $$
);

select cron.schedule('prune-observations-nightly', '15 3 * * *', 'select public.prune_old_observations()');

-- Check it's working:
--   select * from cron.job_run_details order by start_time desc limit 10;
--   select * from net._http_response order by created desc limit 10;
-- Stop it:
--   select cron.unschedule('ingest-wu-every-5-min');
