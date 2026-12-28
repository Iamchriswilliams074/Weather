import type { Day } from './data'

type Summary = Pick<Day, 'day' | 'temp_high_f' | 'temp_low_f' | 'gust_max_mph' | 'rain_total_in'>

const shift = (day: string, by: number) => {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + by)
  return d.toISOString().slice(0, 10)
}
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1

/** Rain over common periods. `today` is the station's own date, YYYY-MM-DD. */
export function rainTotals(days: Summary[], today: string) {
  const period = (label: string, from: string, to = today) => {
    const rain = days
      .filter((d) => d.day >= from && d.day <= to)
      .map((d) => d.rain_total_in)
      .filter((r): r is number => r != null)
    return {
      label,
      rain: rain.length ? rain.reduce((a, b) => a + b, 0) : null,
      rainyDays: rain.filter((r) => r > 0).length,
      missing: daysBetween(from, to) - rain.length,
    }
  }
  const yesterday = shift(today, -1)
  return [
    period('Today', today),
    period('Yesterday', yesterday, yesterday),
    period('Last 7 days', shift(today, -6)),
    period('Last 30 days', shift(today, -29)),
    period('This month', `${today.slice(0, 7)}-01`),
    period('This year', `${today.slice(0, 4)}-01-01`),
  ]
}

/** One row per calendar month, newest first. */
export function byMonth(days: Summary[]): Summary[] {
  const months = new Map<string, Summary[]>()
  for (const d of days) {
    const key = `${d.day.slice(0, 7)}-01`
    months.set(key, [...(months.get(key) ?? []), d])
  }
  const pick = (list: Summary[], key: Exclude<keyof Summary, 'day'>, join: (a: number, b: number) => number) => {
    const values = list.map((d) => d[key]).filter((v): v is number => v != null)
    return values.length ? values.reduce((x, y) => join(x, y)) : null
  }
  return [...months].reverse().map(([day, list]) => ({
    day,
    temp_high_f: pick(list, 'temp_high_f', Math.max),
    temp_low_f: pick(list, 'temp_low_f', Math.min),
    gust_max_mph: pick(list, 'gust_max_mph', Math.max),
    rain_total_in: pick(list, 'rain_total_in', (a, b) => a + b),
  }))
}
