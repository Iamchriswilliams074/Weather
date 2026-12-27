-- One-time import of the past year, newest first: 10 days per minute, which stays
-- under Weather Underground's reported 30 requests a minute.
create schema if not exists ops;
create table if not exists ops.history_import (
  day_from   date primary key,
  day_to     date not null,
  request_id bigint
);

insert into ops.history_import (day_from, day_to)
select greatest(d::date - 9, current_date - 364), d::date
from generate_series(date '2026-12-12', current_date - 364, interval '-10 days') as d
on conflict do nothing;

select cron.schedule('import-history', '* * * * *', $job$
  with next as (
    select day_from, day_to from ops.history_import
    where request_id is null order by day_from desc limit 1
  ), sent as (
    select day_from, net.http_post(
      url     := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
                 || '/functions/v1/ingest-wu?mode=history&from=' || day_from || '&to=' || day_to,
      headers := jsonb_build_object(
        'Content-Type',  'application/json',
        'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
      ),
      body    := '{}'::jsonb,
      timeout_milliseconds := 120000
    ) as id from next
  )
  update ops.history_import h set request_id = sent.id
  from sent where h.day_from = sent.day_from
$job$);

select count(*) as minutes_needed from ops.history_import where request_id is null;
