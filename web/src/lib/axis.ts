const MINUTE = 60_000
const DAY_MIN = 1440
const TIME_STEPS = [5, 10, 15, 30, 60, 120, 180, 360, 720, DAY_MIN, 2 * DAY_MIN, 5 * DAY_MIN, 7 * DAY_MIN]

/** Evenly spaced ticks on round local times, labelled by time, or by date at midnight and on longer ranges. */
export function timeAxis(start: number, end: number, maxTicks = 6) {
  const spanMin = (end - start) / MINUTE
  if (spanMin > 120 * DAY_MIN) return monthAxis(start, end, maxTicks)
  const step = TIME_STEPS.find((s) => spanMin / s <= maxTicks) ?? Math.ceil(spanMin / maxTicks / DAY_MIN) * DAY_MIN
  const ticks: number[] = []
  const d = new Date(start)
  d.setHours(0, 0, 0, 0)
  // Step in local time so ticks stay on round hours across daylight-saving changes.
  for (let n = 0; ; n++) {
    const t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, n * step).getTime()
    if (t > end) break
    if (t >= start && t !== ticks[ticks.length - 1]) ticks.push(t)
  }
  const label = (t: number) => {
    const at = new Date(t)
    const midnight = at.getHours() === 0 && at.getMinutes() === 0
    if (step >= DAY_MIN || midnight) return at.toLocaleDateString([], { month: 'short', day: 'numeric' })
    return at.toLocaleTimeString([], step < 60 ? { hour: 'numeric', minute: '2-digit' } : { hour: 'numeric' })
  }
  return { ticks, label }
}

function monthAxis(start: number, end: number, maxTicks: number) {
  const from = new Date(start)
  const step = Math.ceil((end - start) / (30.4 * DAY_MIN * MINUTE) / maxTicks)
  const ticks: number[] = []
  for (let m = 1; ; m += step) {
    const t = new Date(from.getFullYear(), from.getMonth() + m, 1).getTime()
    if (t > end) break
    ticks.push(t)
  }
  return { ticks, label: (t: number) => new Date(t).toLocaleDateString([], { month: 'short' }) }
}

/** Round-number value axis. minStep stops tiny wobbles from filling the chart. */
export function valueAxis(values: number[], minStep: number, fromZero = false) {
  if (!values.length) return { ticks: [0, minStep], digits: 0 }
  const lo = fromZero ? 0 : Math.min(...values)
  const hi = Math.max(...values)
  const rough = Math.max((hi - lo) / 4, minStep)
  const mag = 10 ** Math.floor(Math.log10(rough) + 1e-9)
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= rough * 0.999)!
  const first = Math.floor(lo / step + 1e-6)
  const last = Math.max(Math.ceil(hi / step - 1e-6), first + 2)
  const digits = Math.max(0, -Math.floor(Math.log10(step) + 1e-9))
  const ticks = Array.from({ length: last - first + 1 }, (_, i) => +((first + i) * step).toFixed(digits))
  return { ticks, digits }
}
