-- One small row per day, so long views load fast. Summaries are kept after the
-- detailed readings are pruned at 365 days.
create table if not exists public.daily_summary (
  station_id    text not null,
  day           date not null,
  temp_high_f   numeric,
  temp_low_f    numeric,
  wind_avg_mph  numeric,
  gust_max_mph  numeric,
  pressure_avg  numeric,
  rain_total_in numeric,
  readings      integer not null,
  primary key (station_id, day)
);

alter table public.daily_summary enable row level security;
revoke all on public.daily_summary from anon, authenticated;
grant select on public.daily_summary to anon, authenticated;
drop policy if exists "Public can read daily summaries" on public.daily_summary;
create policy "Public can read daily summaries"
  on public.daily_summary for select to anon, authenticated using (true);

-- Recalculates today and the previous days_back days (station-local days).
create or replace function public.refresh_daily_summary(days_back integer)
returns void language sql set search_path = '' as $fn$
  insert into public.daily_summary
  select station_id,
         (observed_at at time zone 'America/New_York')::date,
         max(temp_f), min(temp_f),
         round(avg(wind_speed_mph), 1), max(wind_gust_mph),
         round(avg(pressure_inhg), 2), max(precip_total_in),
         count(*)
  from public.observations
  where observed_at >= ((now() at time zone 'America/New_York')::date - days_back)::timestamp
                       at time zone 'America/New_York'
  group by 1, 2
  on conflict (station_id, day) do update set
    temp_high_f = excluded.temp_high_f, temp_low_f = excluded.temp_low_f,
    wind_avg_mph = excluded.wind_avg_mph, gust_max_mph = excluded.gust_max_mph,
    pressure_avg = excluded.pressure_avg, rain_total_in = excluded.rain_total_in,
    readings = excluded.readings;
$fn$;
revoke execute on function public.refresh_daily_summary(integer) from public, anon, authenticated;

select public.refresh_daily_summary(364);
select cron.schedule('refresh-daily-summary', '*/10 * * * *', 'select public.refresh_daily_summary(1)');
