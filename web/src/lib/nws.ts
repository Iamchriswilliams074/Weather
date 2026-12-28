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
export type Hour = Period & { windSpeed: string; relativeHumidity: { value: number | null } }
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

/** Finds the forecast addresses for town once per visit. */
let found: Promise<{ forecast: string; forecastHourly: string }> | null = null
function links() {
  found ??= get(`https://api.weather.gov/points/${TOWN}`).then((p) => p.properties)
  found.catch(() => (found = null))
  return found
}

export async function fetchForecast(): Promise<Period[]> {
  return (await get((await links()).forecast)).properties.periods
}

export async function fetchHourly(): Promise<Hour[]> {
  return (await get((await links()).forecastHourly)).properties.periods
}

/** The hours still ahead, starting with the current one. */
export const nextHours = (hours: Hour[], count: number, now = Date.now()) =>
  hours.filter((h) => Date.parse(h.endTime) > now).slice(0, count)

/** NWS wind chill (50° and below) or heat index (80° and above); otherwise just the temperature. */
export function feelsLike(h: Hour) {
  const t = h.temperature
  const wind = Math.max(0, ...(h.windSpeed?.match(/\d+/g) ?? []).map(Number))
  const rh = h.relativeHumidity?.value
  if (t <= 50 && wind >= 3) {
    const v = wind ** 0.16
    return Math.min(t, 35.74 + 0.6215 * t - 35.75 * v + 0.4275 * t * v)
  }
  if (t < 80 || rh == null) return t
  let hi = -42.379 + 2.04901523 * t + 10.14333127 * rh - 0.22475541 * t * rh - 0.00683783 * t * t
    - 0.05481717 * rh * rh + 0.00122874 * t * t * rh + 0.00085282 * t * rh * rh - 0.00000199 * t * t * rh * rh
  if (rh < 13 && t <= 112) hi -= ((13 - rh) / 4) * Math.sqrt((17 - Math.abs(t - 95)) / 17)
  else if (rh > 85 && t <= 87) hi += ((rh - 85) / 10) * ((87 - t) / 5)
  return hi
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

export function symbol(text: string, isDay = true) {
  const t = text.toLowerCase()
  if (t.includes('thunder')) return '⛈️'
  if (/snow|sleet|ice|freezing|flurr|wintry/.test(t)) return '🌨️'
  if (/rain|shower|drizzle/.test(t)) return '🌧️'
  if (/fog|haze|smoke/.test(t)) return '🌫️'
  if (!isDay && /clear|partly/.test(t)) return '🌙'
  if (/partly|mostly sunny|mostly clear/.test(t)) return '⛅'
  if (/cloud|overcast/.test(t)) return '☁️'
  if (/sun|clear/.test(t)) return '☀️'
  return '🌡️'
}
