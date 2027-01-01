import { createClient } from "npm:@supabase/supabase-js@2";

const POINT = "35.075,-85.062";
Deno.serve(async (req) => {
  const secret = Deno.env.get("CRON_SECRET");
  if (!secret || req.headers.get("x-cron-secret") !== secret) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  try {
    const pointResponse = await fetch(`https://api.weather.gov/points/${POINT}`, {
      headers: { "User-Agent": "BackyardWeather (personal weather dashboard)" },
      signal: AbortSignal.timeout(15000),
    });
    if (!pointResponse.ok) throw new Error(`NWS point lookup returned ${pointResponse.status}`);
    const point = await pointResponse.json();
    const hourlyResponse = await fetch(point.properties.forecastHourly, {
      headers: { "User-Agent": "BackyardWeather (personal weather dashboard)" },
      signal: AbortSignal.timeout(15000),
    });
    if (!hourlyResponse.ok) throw new Error(`NWS hourly forecast returned ${hourlyResponse.status}`);
    const forecast = await hourlyResponse.json();
    const issuedAt = forecast.properties.updated ?? new Date().toISOString();
    const rows = (forecast.properties.periods ?? []).map((p: any) => ({
      issued_at: issuedAt,
      valid_at: p.startTime,
      temperature_f: p.temperature,
      short_forecast: p.shortForecast ?? "",
      probability_of_precipitation: p.probabilityOfPrecipitation?.value ?? null,
    }));
    const { error } = await supabase.from("nws_forecast_snapshots").upsert(rows, {
      onConflict: "issued_at,valid_at", ignoreDuplicates: true,
    });
    if (error) throw error;
    return Response.json({ stored: rows.length, issued_at: issuedAt });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
});
