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

/** One station-local day, from the daily_summary table. */
export type Day = {
  day: string
  observed_at: string
  temp_high_f: number | null
  temp_low_f: number | null
  wind_avg_mph: number | null
  gust_max_mph: number | null
  pressure_avg: number | null
  rain_total_in: number | null
}

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
export const STATION_ID = (import.meta.env.VITE_STATION_ID as string) || 'KTNOOLTE104'
export const STATION_NAME = (import.meta.env.VITE_STATION_NAME as string) || 'My station'
/** Daily totals follow the station's own midnight; keep in step with 009_fix_rain_totals.sql. */
const STATION_TZ = 'America/New_York'
export const stationToday = () => new Date().toLocaleDateString('en-CA', { timeZone: STATION_TZ })

/** No Supabase keys configured -> the app runs on generated sample data. */
export const isDemo = !url || !key
export const supabase = isDemo ? null : createClient(url!, key!)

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

/** Small independent query for current conditions; full history still refreshes every five minutes. */
export async function fetchRecentObservations(after?: string): Promise<Observation[]> {
  if (!supabase) return sampleData(2).filter(r => !after || r.observed_at > after)
  let query = supabase.from('observations').select(COLUMNS).eq('station_id', STATION_ID)
  query = after ? query.gt('observed_at', after) : query.gte('observed_at', new Date(Date.now() - 2 * 3600_000).toISOString())
  const { data, error } = await query.order('observed_at', { ascending: false }).limit(120)
  if (error) throw new Error(error.message)
  return ((data ?? []) as unknown as Observation[]).reverse()
}

export async function fetchDays(count: number): Promise<Day[]> {
  let days: Omit<Day, 'observed_at'>[]
  if (supabase) {
    const since = new Date(Date.now() - count * 86_400_000).toISOString().slice(0, 10)
    const { data, error } = await supabase
      .from('daily_summary')
      .select('day,temp_high_f,temp_low_f,wind_avg_mph,gust_max_mph,pressure_avg,rain_total_in')
      .eq('station_id', STATION_ID)
      .gte('day', since)
      .order('day', { ascending: true })
    if (error) throw new Error(error.message)
    days = data ?? []
  } else {
    days = sampleDays(count)
  }
  // Plot each day at its local noon.
  return days.map((d) => ({ ...d, observed_at: `${d.day}T12:00:00` }))
}

function sampleDays(count: number): Omit<Day, 'observed_at'>[] {
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.now() - (count - 1 - i) * 86_400_000)
    const season = 60 - 22 * Math.cos((d.getMonth() / 12) * 2 * Math.PI) + Math.sin(i) * 5
    return {
      day: d.toISOString().slice(0, 10),
      temp_high_f: +(season + 9).toFixed(1),
      temp_low_f: +(season - 9).toFixed(1),
      wind_avg_mph: +(3 + Math.sin(i / 3) * 2).toFixed(1),
      gust_max_mph: +(14 + Math.sin(i / 3) * 9).toFixed(1),
      pressure_avg: +(30.1 + Math.sin(i / 5) * 0.2).toFixed(2),
      rain_total_in: i % 6 === 0 ? 0.4 : 0,
    }
  })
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
