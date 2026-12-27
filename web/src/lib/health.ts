import { supabase } from './data'

export type Outage = { kind: 'station' | 'outdoor'; started: string; ended: string | null; temp_before: number | null }
export type Health = {
  last_reading: string | null
  last_outdoor_reading: string | null
  coldest: { temp_f: number; at: string } | null
  readings_7d: number
  outdoor_7d: number
  outages: Outage[]
  failures: { happened_at: string; status_code: number | null; message: string | null }[]
}

/** One reading every 5 minutes for 7 days. */
export const EXPECTED_7D = 7 * 288

export async function fetchHealth(): Promise<Health> {
  if (!supabase) return sampleHealth()
  const { data, error } = await supabase.rpc('station_health')
  if (error) {
    throw new Error(error.code === '42501' ? "This account isn't allowed to see this page." : error.message)
  }
  return data as Health
}

export function duration(from: string, to: string | null) {
  const mins = Math.round(((to ? new Date(to).getTime() : Date.now()) - new Date(from).getTime()) / 60_000)
  if (mins < 90) return `${mins} min`
  const hours = Math.round(mins / 60)
  return hours < 48 ? `${hours} hr` : `${Math.round(hours / 24)} days`
}

function sampleHealth(): Health {
  const at = (hoursAgo: number) => new Date(Date.now() - hoursAgo * 3600_000).toISOString()
  return {
    last_reading: at(0.05),
    last_outdoor_reading: at(1.5),
    coldest: { temp_f: 24.1, at: at(60) },
    readings_7d: 2010,
    outdoor_7d: 1850,
    outages: [
      { kind: 'outdoor', started: at(1.5), ended: null, temp_before: 28.4 },
      { kind: 'station', started: at(200), ended: at(193), temp_before: 41 },
      { kind: 'outdoor', started: at(700), ended: at(664), temp_before: 45.8 },
    ],
    failures: [{ happened_at: at(5), status_code: 502, message: '{"error":"Weather Underground returned 503"}' }],
  }
}
