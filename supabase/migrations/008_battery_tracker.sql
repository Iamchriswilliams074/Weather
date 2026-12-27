-- Battery changes and "outdoor numbers went blank" sightings, for signed-in members only.
-- Run after 007.
create table if not exists public.station_events (
  id           bigint generated always as identity primary key,
  kind         text not null check (kind in ('blank', 'battery')),
  happened_at  timestamptz not null default now(),
  battery_type text check (battery_type in ('alkaline', 'lithium')),
  temp_f       numeric,
  created_at   timestamptz not null default now(),
  unique (kind, happened_at),
  check ((kind = 'battery') = (battery_type is not null))
);

alter table public.station_events enable row level security;
revoke all on public.station_events from anon, authenticated;
grant select, delete on public.station_events to authenticated;
grant insert (kind, happened_at, battery_type) on public.station_events to authenticated;

drop policy if exists "Members read events" on public.station_events;
create policy "Members read events" on public.station_events
  for select to authenticated using ((select public.is_member()));
drop policy if exists "Members add events" on public.station_events;
create policy "Members add events" on public.station_events
  for insert to authenticated with check ((select public.is_member()) and happened_at <= now() + interval '5 minutes');
drop policy if exists "Members remove events" on public.station_events;
create policy "Members remove events" on public.station_events
  for delete to authenticated using ((select public.is_member()));

-- Fill in the outdoor temperature from the nearest reading within 30 minutes.
create or replace function ops.set_event_temperature()
returns trigger language plpgsql security definer set search_path = '' as $fn$
begin
  select o.temp_f into new.temp_f
  from public.observations o
  where o.temp_f is not null
    and o.observed_at between new.happened_at - interval '30 minutes' and new.happened_at + interval '30 minutes'
  order by abs(extract(epoch from o.observed_at - new.happened_at))
  limit 1;
  return new;
end;
$fn$;
drop trigger if exists set_event_temperature on public.station_events;
create trigger set_event_temperature before insert on public.station_events
  for each row execute function ops.set_event_temperature();

-- Past battery changes, timed from when the outdoor sensor came back.
insert into public.station_events (kind, happened_at, battery_type) values
  ('battery', '2026-06-26 18:44 America/New_York', 'alkaline'),
  ('battery', '2026-11-25 13:34 America/New_York', 'alkaline')
on conflict do nothing;

select kind, happened_at, battery_type, temp_f from public.station_events order by happened_at;
