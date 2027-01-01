type Reading = { observed_at: string; temp_f: number | null }
type ForecastHour = { startTime: string; endTime: string; temperature: number }
const MIN = 60_000
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

// NWS gives hourly values; align them with the observation clock, not a rounded hour.
export function forecastAt(hours: ForecastHour[], time: number): number | null {
  for (let i = 0; i < hours.length; i++) {
    const start = Date.parse(hours[i].startTime)
    const end = Date.parse(hours[i].endTime)
    if (time >= start && time < end) {
      const next = hours[i + 1]
      const nextStart = next && Date.parse(next.startTime)
      return next && nextStart === end
        ? hours[i].temperature + (next.temperature - hours[i].temperature) * (time - start) / (end - start)
        : hours[i].temperature
    }
  }
  return null
}

// Conservative local correction, with a short-lived trend contribution. No change to official alerts.
export function localTemperature(hours: ForecastHour[], rows: Reading[], target: number, now = Date.now()): number | null {
  const newest = rows.at(-1)
  if (!newest || newest.temp_f == null) return null
  const observed = Date.parse(newest.observed_at)
  if (!Number.isFinite(observed) || now - observed > 10 * MIN || observed > now + MIN) return null
  const baseline = forecastAt(hours, observed)
  const forecast = forecastAt(hours, target)
  if (baseline == null || forecast == null) return null
  const lead = Math.max(0, (target - observed) / (60 * MIN))
  const bias = clamp(newest.temp_f - baseline, -12, 12)
  const earlier = rows.find(r => r.temp_f != null && Date.parse(r.observed_at) >= observed - 60 * MIN && Date.parse(r.observed_at) <= observed - 20 * MIN)
  let trend = 0
  if (earlier && earlier.temp_f != null) {
    const t = Date.parse(earlier.observed_at)
    const previous = forecastAt(hours, t)
    if (previous != null) {
      const differencePerHour = ((newest.temp_f - earlier.temp_f) - (baseline - previous)) / ((observed - t) / (60 * MIN))
      trend = clamp(differencePerHour, -4, 4) * Math.min(lead, 1) * Math.max(0, 1 - lead / 2)
    }
  }
  return Math.round(forecast + bias * Math.max(0, 1 - lead / 6) + trend)
}
