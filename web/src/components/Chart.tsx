import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Observation } from '../lib/data'
import { timeAxis, valueAxis } from '../lib/axis'

type Series = { key: keyof Observation; name: string; color: string }

type Props = {
  title: string
  unit: string
  rows: Observation[]
  series: Series[]
  area?: boolean
  digits?: number
  /** Smallest spacing between value labels. */
  minStep: number
  fromZero?: boolean
}

type Point = Partial<Observation> & { t: number }

/** Keep charts fast: at most ~400 points no matter the range. */
function downsample(rows: Observation[], max = 400) {
  if (rows.length <= max) return rows
  const step = Math.ceil(rows.length / max)
  return rows.filter((_, i) => i % step === 0 || i === rows.length - 1)
}

/** Add an empty point inside long gaps so the line breaks instead of bridging missing data. */
function withGaps(rows: Observation[]): Point[] {
  const out: Point[] = []
  const pts = rows.map((o) => ({ ...o, t: new Date(o.observed_at).getTime() }))
  const typical = pts.length > 1 ? pts.map((p, i) => (i ? p.t - pts[i - 1].t : 0)).sort((a, b) => a - b)[pts.length >> 1] : 0
  const limit = Math.max(30 * 60_000, typical * 3)
  pts.forEach((p, i) => {
    if (i && p.t - pts[i - 1].t > limit) out.push({ t: (p.t + pts[i - 1].t) / 2 })
    out.push(p)
  })
  return out
}

export function Chart({ title, unit, rows, series, area, digits = 1, minStep, fromZero }: Props) {
  const data = withGaps(downsample(rows))
  const x = timeAxis(data[0].t, data[data.length - 1].t)
  const y = valueAxis(
    data.flatMap((p) => series.map((s) => p[s.key])).filter((v): v is number => typeof v === 'number'),
    minStep,
    fromZero,
  )
  const common = {
    data,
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
        labelFormatter={(v) => new Date(Number(v)).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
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
        {area ? (
          <AreaChart {...common}>
            {axes}
            {series.map((s) => (
              <Area key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color}
                fill={s.color} fillOpacity={0.2} strokeWidth={2} dot={false} isAnimationActive={false} />
            ))}
          </AreaChart>
        ) : (
          <LineChart {...common}>
            {axes}
            {series.map((s) => (
              <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color}
                strokeWidth={2} dot={false} isAnimationActive={false} />
            ))}
          </LineChart>
        )}
      </ResponsiveContainer>
    </section>
  )
}
