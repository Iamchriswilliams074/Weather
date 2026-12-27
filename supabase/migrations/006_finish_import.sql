-- Run once the import from 005 has finished: rebuilds the daily summaries,
-- removes the temporary import job, and shows what came in.
select public.refresh_daily_summary(364);
select cron.unschedule('import-history');

select to_char(day, 'YYYY-MM') as month,
       count(*) filter (where readings >= 250) as full_days,
       sum(readings) as readings,
       min(temp_low_f) as low,
       max(temp_high_f) as high,
       sum(rain_total_in) as rain_in
from public.daily_summary
group by 1
order by 1 desc;
