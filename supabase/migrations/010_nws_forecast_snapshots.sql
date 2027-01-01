-- Compact, deduplicated forecast history for evaluating local corrections.
create table if not exists public.nws_forecast_snapshots (
  id bigint generated always as identity primary key,
  issued_at timestamptz not null,
  valid_at timestamptz not null,
  temperature_f integer not null,
  short_forecast text not null,
  probability_of_precipitation integer,
  fetched_at timestamptz not null default now(),
  unique (issued_at, valid_at)
);
create index if not exists nws_forecast_snapshots_valid_idx
  on public.nws_forecast_snapshots (valid_at desc);
alter table public.nws_forecast_snapshots enable row level security;
revoke all on public.nws_forecast_snapshots from anon, authenticated;
-- The collector uses the service role; public reads are unnecessary for collection.
