// Supabase Edge Function: pulls readings from the Weather Underground PWS API
// and upserts them into public.observations.
//
// Secrets (Dashboard -> Edge Functions -> Secrets):
//   WU_API_KEY     your key from wunderground.com -> Member Settings -> API Keys
//   WU_STATION_ID  e.g. KTNOOLTE104
//   CRON_SECRET    a long random password you make up; callers must send it as x-cron-secret
// Turn OFF "Verify JWT" for this function: CRON_SECRET protects it instead, which
// works with both Supabase's legacy and newer API keys.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.
//
// Call it with no body for the latest reading, or ?mode=backfill to load
// today's 5-minute history (handy the first time you set things up).

import { createClient } from "npm:@supabase/supabase-js@2";

const WU_BASE = "https://api.weather.com/v2/pws/observations";

type WuObs = Record<string, any> & { imperial?: Record<string, any> };

// "current" readings use temp/windSpeed; history readings use tempAvg/windspeedAvg.
function pick(o: Record<string, any> | undefined, ...keys: string[]) {
  if (!o) return null;
  for (const k of keys) if (o[k] !== undefined && o[k] !== null) return o[k];
  return null;
}

// Wind chill applies in the cold, heat index in the heat, plain temperature between.
function feelsLike(i: Record<string, any> | undefined, temp: number | null) {
  if (temp === null) return null;
  if (temp <= 50) return pick(i, "windChill", "windchillAvg") ?? temp;
  if (temp >= 80) return pick(i, "heatIndex", "heatindexAvg") ?? temp;
  return temp;
}

function toRow(o: WuObs) {
  const i = o.imperial;
  const temp = pick(i, "temp", "tempAvg");
  return {
    station_id: o.stationID,
    observed_at: o.obsTimeUtc,
    temp_f: temp,
    feels_like_f: feelsLike(i, temp),
    dewpoint_f: pick(i, "dewpt", "dewptAvg"),
    humidity_pct: pick(o, "humidity", "humidityAvg"),
    wind_speed_mph: pick(i, "windSpeed", "windspeedAvg"),
    wind_gust_mph: pick(i, "windGust", "windgustHigh"),
    wind_dir_deg: pick(o, "winddir", "winddirAvg"),
    pressure_inhg: pick(i, "pressure", "pressureMax"),
    precip_rate_in: pick(i, "precipRate"),
    precip_total_in: pick(i, "precipTotal"),
    solar_wm2: pick(o, "solarRadiation", "solarRadiationHigh"),
    uv_index: pick(o, "uv", "uvHigh"),
    raw: o,
  };
}

Deno.serve(async (req) => {
  const cronSecret = Deno.env.get("CRON_SECRET");
  if (!cronSecret) return Response.json({ error: "CRON_SECRET secret must be set" }, { status: 500 });
  if (req.headers.get("x-cron-secret") !== cronSecret) {
    return Response.json({ error: "Missing or wrong x-cron-secret header" }, { status: 401 });
  }

  const apiKey = Deno.env.get("WU_API_KEY");
  const stationId = Deno.env.get("WU_STATION_ID");
  if (!apiKey || !stationId) {
    return Response.json({ error: "WU_API_KEY and WU_STATION_ID secrets must be set" }, { status: 500 });
  }

  const backfill = new URL(req.url).searchParams.get("mode") === "backfill";
  const path = backfill ? "all/1day" : "current";
  const url = `${WU_BASE}/${path}?stationId=${encodeURIComponent(stationId)}` +
    `&format=json&units=e&numericPrecision=decimal&apiKey=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url);
  if (res.status === 204) {
    return Response.json({ inserted: 0, note: "Station has no recent data (is it online?)" });
  }
  if (!res.ok) {
    return Response.json({ error: `Weather Underground returned ${res.status}` }, { status: 502 });
  }

  const body = await res.json();
  const rows = (body.observations ?? []).map(toRow);
  if (rows.length === 0) return Response.json({ inserted: 0 });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const { error } = await supabase
    .from("observations")
    .upsert(rows, { onConflict: "station_id,observed_at", ignoreDuplicates: true });

  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ inserted: rows.length, mode: backfill ? "backfill" : "current" });
});
