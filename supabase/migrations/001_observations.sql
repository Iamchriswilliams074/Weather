-- Weather observations from the station, one row per reading.
-- Run this in Supabase: SQL Editor -> New query -> paste -> Run.

create table if not exists public.observations (
  id              bigint generated always as identity primary key,
  station_id      text        not null,
  observed_at     timestamptz not null,
  temp_f          numeric,
  feels_like_f    numeric,
  dewpoint_f      numeric,
  humidity_pct    numeric,
  wind_speed_mph  numeric,
  wind_gust_mph   numeric,
  wind_dir_deg    numeric,
  pressure_inhg   numeric,
  precip_rate_in  numeric,
  precip_total_in numeric,
  solar_wm2       numeric,
  uv_index        numeric,
  raw             jsonb,
  inserted_at     timestamptz not null default now(),
  -- The same reading fetched twice is stored once.
  unique (station_id, observed_at)
);

create index if not exists observations_station_time_idx
  on public.observations (station_id, observed_at desc);

-- Row Level Security: the public (anon) key can only READ.
-- Writes happen from the Edge Function using the service-role key, which bypasses RLS.
alter table public.observations enable row level security;

drop policy if exists "Public can read observations" on public.observations;
create policy "Public can read observations"
  on public.observations for select
  to anon, authenticated
  using (true);

-- Free tier has 500 MB. A reading every 5 minutes is ~105k rows/year (well under),
-- but keep a year of detail and let older rows go.
create or replace function public.prune_old_observations()
returns void language sql as $$
  delete from public.observations where observed_at < now() - interval '365 days';
$$;
