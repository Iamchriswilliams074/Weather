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
// Modes:
//   (none)                                       the latest reading
//   ?mode=backfill                               today's 5-minute history
//   ?mode=history&from=2026-12-13&to=2026-12-27  past days (station-local dates)
// backfill and history skip times that already have a reading, so re-running is safe.

import { createClient } from "npm:@supabase/supabase-js@2";

const WU_BASE = "https://api.weather.com/v2/pws";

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

type Row = ReturnType<typeof toRow>;

const MAX_HISTORY_DAYS = 31;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Every date from..to inclusive, or null if the range is invalid or too long. */
function listDays(from: string | null, to: string | null) {
  const parse = (v: string | null) => {
    if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
    const d = new Date(`${v}T00:00:00Z`);
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? d.getTime() : null;
  };
  const start = parse(from);
  const end = parse(to);
  if (start === null || end === null || end < start) return null;
  const count = (end - start) / 86_400_000 + 1;
  if (count > MAX_HISTORY_DAYS) return null;
  return Array.from({ length: count }, (_, i) => new Date(start + i * 86_400_000).toISOString().slice(0, 10));
}

async function fetchRows(path: string, stationId: string, apiKey: string, extra: Record<string, string> = {}) {
  const query = new URLSearchParams({
    stationId, format: "json", units: "e", numericPrecision: "decimal", ...extra, apiKey,
  });
  const res = await fetch(`${WU_BASE}/${path}?${query}`);
  if (res.status === 204) return [];
  if (!res.ok) throw new Error(`Weather Underground returned ${res.status}`);
  const body = await res.json();
  return (body.observations ?? []).map(toRow) as Row[];
}

async function save(supabase: any, rows: Row[]) {
  const { error } = await supabase
    .from("observations")
    .upsert(rows, { onConflict: "station_id,observed_at", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
}

/** Saves rows that aren't within 2.5 minutes of a stored reading; returns how many. */
async function saveMissing(supabase: any, stationId: string, rows: Row[]) {
  if (rows.length === 0) return 0;
  const NEAR = 150_000;
  const times = rows.map((r) => Date.parse(r.observed_at));
  const { data, error } = await supabase
    .from("observations")
    .select("observed_at")
    .eq("station_id", stationId)
    .gte("observed_at", new Date(Math.min(...times) - NEAR).toISOString())
    .lte("observed_at", new Date(Math.max(...times) + NEAR).toISOString());
  if (error) throw new Error(error.message);
  const stored = (data as { observed_at: string }[]).map((d) => Date.parse(d.observed_at));
  const missing = rows.filter((_, i) => !stored.some((t) => Math.abs(t - times[i]) < NEAR));
  if (missing.length) await save(supabase, missing);
  return missing.length;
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

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const params = new URL(req.url).searchParams;
  const mode = params.get("mode") ?? "current";

  try {
    if (mode === "history") {
      const days = listDays(params.get("from"), params.get("to"));
      if (!days) {
        return Response.json(
          { error: `history needs from and to as YYYY-MM-DD, at most ${MAX_HISTORY_DAYS} days` },
          { status: 400 },
        );
      }
      const results: Record<string, number | string> = {};
      let inserted = 0;
      // One day at a time, so a problem with one day doesn't lose the others.
      for (const day of days) {
        try {
          const rows = await fetchRows("history/all", stationId, apiKey, { date: day.replaceAll("-", "") });
          results[day] = await saveMissing(supabase, stationId, rows);
          inserted += results[day] as number;
        } catch (e) {
          results[day] = message(e);
        }
      }
      return Response.json({ inserted, mode, days: results });
    }

    if (mode === "backfill") {
      const rows = await fetchRows("observations/all/1day", stationId, apiKey);
      return Response.json({ inserted: await saveMissing(supabase, stationId, rows), mode });
    }

    const rows = await fetchRows("observations/current", stationId, apiKey);
    if (rows.length === 0) {
      return Response.json({ inserted: 0, note: "Station has no recent data (is it online?)" });
    }
    await save(supabase, rows);
    return Response.json({ inserted: rows.length, mode: "current" });
  } catch (e) {
    return Response.json({ error: message(e) }, { status: 502 });
  }
});
