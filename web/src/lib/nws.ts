/** Forecast and alerts from the National Weather Service (api.weather.gov): free, no key. */

// The middle of town, not the station: this file is public.
const TOWN = '35.075,-85.062'
/** Closest NWS radar to town (Huntsville, about 59 miles). */
export const RADAR = 'KHTX'
export const RADAR_PAGE = `https://radar.weather.gov/station/${RADAR.toLowerCase()}/standard`

export type Period = {
  name: string
  startTime: string
  endTime: string
  isDaytime: boolean
  temperature: number
  probabilityOfPrecipitation: { value: number | null } | null
  shortForecast: string
  detailedForecast: string
}
export type ForecastDay = { name: string; text: string; high: number | null; low: number | null; rain: number }
export type Alert = {
  id: string
  event: string
  severity: string
  headline: string | null
  description: string | null
  instruction: string | null
  expires: string
  ends: string | null
}

async function get(url: string) {
  // The NWS service often hiccups, so try twice.
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15_000) })
      if (!res.ok) throw new Error(`NWS answered ${res.status}`)
      return await res.json()
    } catch (e) {
      if (attempt === 2) throw e
      await new Promise((r) => setTimeout(r, 1500))
    }
  }
}

export async function fetchForecast(): Promise<Period[]> {
  const point = await get(`https://api.weather.gov/points/${TOWN}`)
  return (await get(point.properties.forecast)).properties.periods
}

export async function fetchAlerts(): Promise<Alert[]> {
  const data = await get(`https://api.weather.gov/alerts/active?status=actual&point=${TOWN}`)
  return data.features.map((f: { properties: Alert }) => f.properties)
}

/** Joins each day with the night after it. Starts with a lone night in the evening. */
export function toDays(periods: Period[], now = Date.now()): ForecastDay[] {
  const days: ForecastDay[] = []
  let open = false
  for (const p of periods) {
    if (Date.parse(p.endTime) <= now) continue
    const rain = p.probabilityOfPrecipitation?.value ?? 0
    if (p.isDaytime || !open) {
      days.push({ name: p.name, text: p.shortForecast, high: p.isDaytime ? p.temperature : null, low: p.isDaytime ? null : p.temperature, rain })
      open = p.isDaytime
    } else {
      const day = days[days.length - 1]
      day.low = p.temperature
      day.rain = Math.max(day.rain, rain)
      open = false
    }
  }
  return days
}

export function symbol(text: string) {
  const t = text.toLowerCase()
  if (t.includes('thunder')) return '⛈️'
  if (/snow|sleet|ice|freezing|flurr|wintry/.test(t)) return '🌨️'
  if (/rain|shower|drizzle/.test(t)) return '🌧️'
  if (/fog|haze|smoke/.test(t)) return '🌫️'
  if (/partly|mostly sunny|mostly clear/.test(t)) return '⛅'
  if (/cloud|overcast/.test(t)) return '☁️'
  if (/sun|clear/.test(t)) return '☀️'
  return '🌡️'
}
