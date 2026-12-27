import { createClient } from '@supabase/supabase-js'

export type Observation = {
  observed_at: string
  temp_f: number | null
  feels_like_f: number | null
  dewpoint_f: number | null
  humidity_pct: number | null
  wind_speed_mph: number | null
  wind_gust_mph: number | null
  wind_dir_deg: number | null
  pressure_inhg: number | null
  precip_rate_in: number | null
  precip_total_in: number | null
  solar_wm2: number | null
  uv_index: number | null
}

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
export const STATION_ID = (import.meta.env.VITE_STATION_ID as string) || 'KTNOOLTE104'
export const STATION_NAME = (import.meta.env.VITE_STATION_NAME as string) || 'My station'

/** No Supabase keys configured -> the app runs on generated sample data. */
export const isDemo = !url || !key
const supabase = isDemo ? null : createClient(url!, key!)

const COLUMNS =
  'observed_at,temp_f,feels_like_f,dewpoint_f,humidity_pct,wind_speed_mph,wind_gust_mph,' +
  'wind_dir_deg,pressure_inhg,precip_rate_in,precip_total_in,solar_wm2,uv_index'

export async function fetchObservations(hours: number): Promise<Observation[]> {
  const since = new Date(Date.now() - hours * 3600_000).toISOString()
  if (!supabase) return sampleData(hours)

  // PostgREST caps a response at 1000 rows by default, so page through.
  const rows: Observation[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('observations')
      .select(COLUMNS)
      .eq('station_id', STATION_ID)
      .gte('observed_at', since)
      .order('observed_at', { ascending: true })
      .range(from, from + 999)
    if (error) throw new Error(error.message)
    rows.push(...((data ?? []) as unknown as Observation[]))
    if (!data || data.length < 1000) break
  }
  return rows
}

function sampleData(hours: number): Observation[] {
  const out: Observation[] = []
  const end = Date.now()
  let rain = 0
  for (let t = end - hours * 3600_000; t <= end; t += 5 * 60_000) {
    const d = new Date(t)
    const hr = d.getHours() + d.getMinutes() / 60
    const day = Math.sin(((hr - 9) / 24) * 2 * Math.PI)
    const temp = 48 + 12 * day + Math.sin(t / 7e6) * 3
    const raining = Math.sin(t / 2e7) > 0.85
    if (hr < 0.09) rain = 0
    if (raining) rain += 0.01
    out.push({
      observed_at: d.toISOString(),
      temp_f: +temp.toFixed(1),
      feels_like_f: +(temp - 2).toFixed(1),
      dewpoint_f: +(38 + day * 3).toFixed(1),
      humidity_pct: Math.round(70 - day * 20),
      wind_speed_mph: +(Math.abs(Math.sin(t / 3e6)) * 8).toFixed(1),
      wind_gust_mph: +(Math.abs(Math.sin(t / 3e6)) * 14).toFixed(1),
      wind_dir_deg: Math.round((200 + Math.sin(t / 9e6) * 60 + 360) % 360),
      pressure_inhg: +(30.05 + Math.sin(t / 4e7) * 0.15).toFixed(2),
      precip_rate_in: raining ? 0.12 : 0,
      precip_total_in: +rain.toFixed(2),
      solar_wm2: Math.max(0, Math.round(day * 450)),
      uv_index: Math.max(0, Math.round(day * 4)),
    })
  }
  return out
}
