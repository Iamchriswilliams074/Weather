-- The station's rain counter normally resets at midnight. After the clocks
-- change it can reset an hour off for a few days, so the day starts with
-- yesterday's rain still showing. On any day the counter drops, count only the
-- rain that fell that day instead of taking the highest number. Safe to re-run.
create or replace function public.refresh_daily_summary(days_back integer)
returns void language sql set search_path = '' as $fn$
  insert into public.daily_summary
  with readings as (
    select *, (observed_at at time zone 'America/New_York')::date as day
    from public.observations
    where observed_at >= ((now() at time zone 'America/New_York')::date - days_back)::timestamp
                         at time zone 'America/New_York'
  ), steps as (
    select station_id, day, precip_total_in as total,
           lag(precip_total_in) over (partition by station_id, day order by observed_at) as before
    from readings
    where precip_total_in is not null
  ), rain as (
    select station_id, day,
           case when bool_or(total < before)
                then sum(case when before is null then 0
                              when total < before then total
                              else total - before end)
                else max(total) end as total
    from steps
    group by 1, 2
  )
  select r.station_id, r.day,
         max(r.temp_f), min(r.temp_f),
         round(avg(r.wind_speed_mph), 1), max(r.wind_gust_mph),
         round(avg(r.pressure_inhg), 2), max(rain.total),
         count(*)
  from readings r
  left join rain on rain.station_id = r.station_id and rain.day = r.day
  group by 1, 2
  on conflict (station_id, day) do update set
    temp_high_f = excluded.temp_high_f, temp_low_f = excluded.temp_low_f,
    wind_avg_mph = excluded.wind_avg_mph, gust_max_mph = excluded.gust_max_mph,
    pressure_avg = excluded.pressure_avg, rain_total_in = excluded.rain_total_in,
    readings = excluded.readings;
$fn$;
revoke execute on function public.refresh_daily_summary(integer) from public, anon, authenticated;

select public.refresh_daily_summary(364);

-- Shows the four corrected days.
select day, rain_total_in from public.daily_summary
where day between '2026-03-10' and '2026-03-13' order by day;
