const DIRS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']

export const compass = (deg: number | null) =>
  deg == null ? '—' : DIRS[Math.round(deg / 22.5) % 16]

export const num = (v: number | null | undefined, digits = 0) =>
  v == null ? '—' : v.toFixed(digits)

export const timeLabel = (iso: string, hours: number) => {
  const d = new Date(iso)
  return hours > 48
    ? d.toLocaleDateString([], { month: 'short', day: 'numeric' })
    : d.toLocaleTimeString([], { hour: 'numeric' })
}

export const ago = (iso: string) => {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const h = Math.round(mins / 60)
  return h < 48 ? `${h} hr ago` : `${Math.round(h / 24)} days ago`
}

/** Pressure trend over the last 3 hours, the standard forecasting window. */
export function pressureTrend(rows: { observed_at: string; pressure_inhg: number | null }[]) {
  const withP = rows.filter((r) => r.pressure_inhg != null)
  if (withP.length < 2) return null
  const last = withP[withP.length - 1]
  const cutoff = new Date(last.observed_at).getTime() - 3 * 3600_000
  const base = withP.find((r) => new Date(r.observed_at).getTime() >= cutoff)!
  const delta = last.pressure_inhg! - base.pressure_inhg!
  if (Math.abs(delta) < 0.02) return { label: 'Steady', delta }
  return { label: delta > 0 ? 'Rising' : 'Falling', delta }
}
