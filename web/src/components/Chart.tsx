import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { timeAxis, valueAxis } from '../lib/axis'

type Row = { observed_at: string }
type Series<T> = { key: keyof T & string; name: string; color: string }

type Props<T> = {
  title: string
  unit: string
  rows: T[]
  series: Series<T>[]
  area?: boolean
  /** One row per day instead of every few minutes. */
  daily?: boolean
  bars?: boolean
  digits?: number
  /** Smallest spacing between value labels. */
  minStep: number
  fromZero?: boolean
}

const GAP_MS = 30 * 60_000
const DAILY_GAP_MS = 36 * 3600_000

type Point<T> = Partial<T> & { t: number }

/** Keep charts fast, but always keep each stretch's highest and lowest reading so peaks survive. */
function downsample<T>(rows: T[], keys: (keyof T)[], buckets = 200) {
  if (rows.length <= buckets * 2) return rows
  const keep = new Set([0, rows.length - 1])
  const size = rows.length / buckets
  for (let b = 0; b < buckets; b++) {
    const from = Math.floor(b * size)
    const to = Math.floor((b + 1) * size)
    for (const key of keys) {
      let lo = -1
      let hi = -1
      for (let i = from; i < to; i++) {
        const v = rows[i][key]
        if (typeof v !== 'number') continue
        if (lo < 0 || v < (rows[lo][key] as unknown as number)) lo = i
        if (hi < 0 || v > (rows[hi][key] as unknown as number)) hi = i
      }
      if (lo >= 0) keep.add(lo).add(hi)
    }
  }
  return [...keep].sort((a, b) => a - b).map((i) => rows[i])
}

/** Thinned points, plus an empty one inside each long gap so the line breaks instead of bridging it. */
function toPoints<T extends Row>(rows: T[], keys: (keyof T)[], gapMs: number): Point<T>[] {
  const time = (o: T) => new Date(o.observed_at).getTime()
  const points: Point<T>[] = downsample(rows, keys).map((o) => ({ ...o, t: time(o) }))
  // Look for gaps in the full data: thinned points are unevenly spaced.
  for (let i = 1; i < rows.length; i++) {
    const a = time(rows[i - 1])
    const b = time(rows[i])
    if (b - a > gapMs) points.push({ t: (a + b) / 2 } as Point<T>)
  }
  return points.sort((a, b) => a.t - b.t)
}

export function Chart<T extends Row>({ title, unit, rows, series, area, daily, bars, digits = 1, minStep, fromZero }: Props<T>) {
  const data = toPoints(rows, series.map((s) => s.key), daily ? DAILY_GAP_MS : GAP_MS)
  const x = timeAxis(data[0].t, data[data.length - 1].t)
  const y = valueAxis(
    data.flatMap((p) => series.map((s) => p[s.key] as unknown)).filter((v): v is number => typeof v === 'number'),
    minStep,
    fromZero,
  )
  const common = {
    data: data as Record<string, unknown>[],
    margin: { top: 8, right: 8, bottom: 0, left: -16 },
  }
  const axes = (
    <>
      <CartesianGrid stroke="var(--grid)" vertical={false} />
      <XAxis
        dataKey="t"
        type="number"
        scale="time"
        domain={['dataMin', 'dataMax']}
        ticks={x.ticks}
        tickFormatter={x.label}
        minTickGap={12}
        tick={{ fill: 'var(--muted)', fontSize: 12 }}
        stroke="var(--grid)"
      />
      <YAxis
        domain={[y.ticks[0], y.ticks[y.ticks.length - 1]]}
        ticks={y.ticks}
        interval={0}
        tick={{ fill: 'var(--muted)', fontSize: 12 }}
        stroke="var(--grid)"
        tickFormatter={(v) => Number(v).toFixed(y.digits)}
      />
      <Tooltip
        contentStyle={{ background: 'var(--card)', border: '1px solid var(--grid)', borderRadius: 8 }}
        labelFormatter={(v) => new Date(Number(v)).toLocaleString([], daily ? { dateStyle: 'medium' } : { dateStyle: 'medium', timeStyle: 'short' })}
        formatter={(v, name) => [`${Number(v).toFixed(digits)} ${unit}`, name]}
      />
    </>
  )

  return (
    <section className="card chart">
      <header>
        <h2>{title}</h2>
        <div className="legend">
          {series.map((s) => (
            <span key={s.key}>
              <i style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
      </header>
      <ResponsiveContainer width="100%" height={220}>
        {bars ? (
          <BarChart {...common}>
            {axes}
            {series.map((s) => (
              <Bar key={s.key} dataKey={s.key as string} name={s.name} fill={s.color} barSize={3} isAnimationActive={false} />
            ))}
          </BarChart>
        ) : area ? (
          <AreaChart {...common}>
            {axes}
            {series.map((s) => (
              <Area key={s.key} type="monotone" dataKey={s.key as string} name={s.name} stroke={s.color}
                fill={s.color} fillOpacity={0.2} strokeWidth={2} dot={false} isAnimationActive={false} />
            ))}
          </AreaChart>
        ) : (
          <LineChart {...common}>
            {axes}
            {series.map((s) => (
              <Line key={s.key} type="monotone" dataKey={s.key as string} name={s.name} stroke={s.color}
                strokeWidth={2} dot={false} isAnimationActive={false} />
            ))}
          </LineChart>
        )}
      </ResponsiveContainer>
    </section>
  )
}
