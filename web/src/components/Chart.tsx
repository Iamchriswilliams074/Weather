import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Observation } from '../lib/data'
import { timeLabel } from '../lib/format'

type Series = { key: keyof Observation; name: string; color: string }

type Props = {
  title: string
  unit: string
  rows: Observation[]
  hours: number
  series: Series[]
  area?: boolean
  digits?: number
}

/** Keep charts fast: at most ~400 points no matter the range. */
function downsample(rows: Observation[], max = 400) {
  if (rows.length <= max) return rows
  const step = Math.ceil(rows.length / max)
  return rows.filter((_, i) => i % step === 0 || i === rows.length - 1)
}

export function Chart({ title, unit, rows, hours, series, area, digits = 1 }: Props) {
  const data = downsample(rows)
  const common = {
    data,
    margin: { top: 8, right: 8, bottom: 0, left: -16 },
  }
  const axes = (
    <>
      <CartesianGrid stroke="var(--grid)" vertical={false} />
      <XAxis
        dataKey="observed_at"
        tickFormatter={(v) => timeLabel(v, hours)}
        minTickGap={40}
        tick={{ fill: 'var(--muted)', fontSize: 12 }}
        stroke="var(--grid)"
      />
      <YAxis
        domain={['auto', 'auto']}
        tick={{ fill: 'var(--muted)', fontSize: 12 }}
        stroke="var(--grid)"
        tickFormatter={(v) => Number(v).toFixed(digits > 1 ? digits : 0)}
      />
      <Tooltip
        contentStyle={{ background: 'var(--card)', border: '1px solid var(--grid)', borderRadius: 8 }}
        labelFormatter={(v) => new Date(v as string).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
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
                strokeWidth={2} dot={false} isAnimationActive={false} connectNulls />
            ))}
          </LineChart>
        )}
      </ResponsiveContainer>
    </section>
  )
}
