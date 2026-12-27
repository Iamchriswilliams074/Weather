-- Private Station Health page. Before running, put your email address in near the bottom.
-- The ops schema isn't exposed by the API; only station_health() can be called, and it
-- answers only signed-in people whose email is in ops.members.
create schema if not exists ops;

create table if not exists ops.members (email text primary key check (email = lower(email) and email like '%_@_%'));
alter table ops.members enable row level security;

create table if not exists ops.fetch_failures (
  request_id  bigint primary key,
  happened_at timestamptz not null,
  status_code integer,
  message     text
);
alter table ops.fetch_failures enable row level security;

-- Supabase only keeps fetch responses for a few hours, so copy the failed ones.
create or replace function ops.collect_failures()
returns void language sql set search_path = '' as $fn$
  insert into ops.fetch_failures
  select id, created, status_code, left(coalesce(error_msg, content, 'No response'), 300)
  from net._http_response
  where status_code is distinct from 200
  on conflict do nothing;
  delete from ops.fetch_failures where happened_at < now() - interval '90 days';
$fn$;

-- True when the signed-in person is on the list.
create or replace function public.is_member()
returns boolean language sql stable security definer set search_path = '' as $fn$
  select exists (
    select 1 from auth.users u join ops.members m on m.email = lower(u.email)
    where u.id = auth.uid()
  );
$fn$;
revoke execute on function public.is_member() from public, anon;
grant execute on function public.is_member() to authenticated;

create or replace function public.station_health()
returns jsonb language plpgsql stable security definer set search_path = '' as $fn$
declare
  since  timestamptz := now() - interval '90 days';
  result jsonb;
begin
  if not public.is_member() then
    raise exception 'This account does not have access' using errcode = '42501';
  end if;

  with obs as (
    select observed_at, temp_f, (temp_f is null) as silent
    from public.observations where observed_at >= since
  ), marked as (
    select *,
      lag(observed_at) over w as prev_at,
      lag(temp_f) over w as prev_temp,
      row_number() over w - row_number() over (partition by silent order by observed_at) as run
    from obs window w as (order by observed_at)
  ), latest as (
    select max(observed_at) as any_at, max(observed_at) filter (where not silent) as outdoor_at from obs
  ), silent_runs as (
    select min(observed_at) as started, max(observed_at) as last_silent,
           (array_agg(prev_temp order by observed_at))[1] as temp_before
    from marked where silent group by run
  ), outages as (
    -- Nothing arrived at all: console, Wi-Fi, power or Weather Underground.
    select 'station' as kind, prev_at as started, observed_at as ended, prev_temp as temp_before
    from marked where observed_at - prev_at > interval '30 minutes'
    union all
    select 'station', any_at, null, null from latest where now() - any_at > interval '30 minutes'
    union all
    -- The console reported, but without the outdoor sensor: battery or radio signal.
    -- Even one missed reading counts, as short dropouts are the early warning.
    select 'outdoor', r.started,
           (select min(o.observed_at) from obs o where o.observed_at > r.last_silent), r.temp_before
    from silent_runs r
  )
  select jsonb_build_object(
    'last_reading', (select any_at from latest),
    'last_outdoor_reading', (select outdoor_at from latest),
    'coldest', (select jsonb_build_object('temp_f', temp_f, 'at', observed_at)
                from obs where temp_f is not null order by temp_f, observed_at desc limit 1),
    'readings_7d', (select count(*) from obs where observed_at > now() - interval '7 days'),
    'outdoor_7d', (select count(temp_f) from obs where observed_at > now() - interval '7 days'),
    'outages', coalesce((select jsonb_agg(to_jsonb(x) order by x.started desc)
                from (select * from outages order by started desc limit 50) x), '[]'),
    'failures', coalesce((select jsonb_agg(to_jsonb(f) order by f.happened_at desc)
                from (select happened_at, status_code, message from ops.fetch_failures
                      order by happened_at desc limit 20) f), '[]')
  ) into result;
  return result;
end;
$fn$;

revoke execute on function public.station_health() from public, anon;
grant execute on function public.station_health() to authenticated;

insert into ops.members (email) values (lower('YOUR_EMAIL_HERE')) on conflict do nothing;

select ops.collect_failures();
select cron.schedule('collect-fetch-failures', '*/10 * * * *', 'select ops.collect_failures()');
select email as allowed_to_sign_in from ops.members;
