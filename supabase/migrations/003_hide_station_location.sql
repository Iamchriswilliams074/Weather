-- The raw column holds the full Weather Underground response, including the
-- station's coordinates. Let the public key read only the weather columns.
revoke select on public.observations from anon, authenticated;

grant select (
  station_id, observed_at, temp_f, feels_like_f, dewpoint_f, humidity_pct,
  wind_speed_mph, wind_gust_mph, wind_dir_deg, pressure_inhg,
  precip_rate_in, precip_total_in, solar_wm2, uv_index
) on public.observations to anon, authenticated;
