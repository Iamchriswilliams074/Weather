import { useCallback, useEffect, useMemo, useState } from 'react'
import { Chart } from './components/Chart'
import { fetchObservations, isDemo, STATION_ID, STATION_NAME, type Observation } from './lib/data'
import { ago, compass, num, pressureTrend } from './lib/format'

const RANGES = [
  { label: '24h', hours: 24 },
  { label: '7d', hours: 24 * 7 },
  { label: '30d', hours: 24 * 30 },
]
const REFRESH_MS = 5 * 60_000

export default function App() {
  const [hours, setHours] = useState(24)
  const [rows, setRows] = useState<Observation[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      setRows(await fetchObservations(hours))
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [hours])

  useEffect(() => {
    setLoading(true)
    load()
    const id = setInterval(load, REFRESH_MS)
    return () => clearInterval(id)
  }, [load])

  const latest = rows[rows.length - 1]
  const stats = useMemo(() => {
    const temps = rows.map((r) => r.temp_f).filter((v): v is number => v != null)
    const gusts = rows.map((r) => r.wind_gust_mph).filter((v): v is number => v != null)
    return {
      hi: temps.length ? Math.max(...temps) : null,
      lo: temps.length ? Math.min(...temps) : null,
      maxGust: gusts.length ? Math.max(...gusts) : null,
      trend: pressureTrend(rows),
    }
  }, [rows])

  const stale = latest && Date.now() - new Date(latest.observed_at).getTime() > 30 * 60_000

  return (
    <main>
      <header className="top">
        <div>
          <h1>{STATION_NAME}</h1>
          <p className="muted">
            Station {STATION_ID}
            {latest && <> · updated {ago(latest.observed_at)}</>}
            {stale && <span className="badge warn">Station may be offline</span>}
            {isDemo && <span className="badge">Demo data</span>}
          </p>
        </div>
        <nav className="ranges">
          {RANGES.map((r) => (
            <button key={r.hours} className={r.hours === hours ? 'active' : ''} onClick={() => setHours(r.hours)}>
              {r.label}
            </button>
          ))}
        </nav>
      </header>

      {error && <div className="card error">Couldn't load data: {error}</div>}
      {!error && !loading && !latest && (
        <div className="card">No readings yet. Once the ingest job runs, data will show up here.</div>
      )}

      {latest && (
        <>
          <section className="now">
            <div className="card hero">
              <span className="label">Temperature</span>
              <span className="big">{num(latest.temp_f, 1)}°</span>
              <span className="muted">
                Feels like {num(latest.feels_like_f)}° · {RANGES.find((r) => r.hours === hours)?.label} high {num(stats.hi)}° / low {num(stats.lo)}°
              </span>
            </div>
            <Stat label="Humidity" value={`${num(latest.humidity_pct)}%`} sub={`Dew point ${num(latest.dewpoint_f)}°`} />
            <Stat
              label="Wind"
              value={`${num(latest.wind_speed_mph)} mph`}
              sub={`${compass(latest.wind_dir_deg)} · gust ${num(latest.wind_gust_mph)} (max ${num(stats.maxGust)})`}
            />
            <Stat
              label="Pressure"
              value={`${num(latest.pressure_inhg, 2)} inHg`}
              sub={stats.trend ? `${stats.trend.label} (${stats.trend.delta >= 0 ? '+' : ''}${stats.trend.delta.toFixed(2)} / 3h)` : '—'}
            />
            <Stat label="Rain today" value={`${num(latest.precip_total_in, 2)} in`} sub={`Rate ${num(latest.precip_rate_in, 2)} in/hr`} />
            {(latest.solar_wm2 != null || latest.uv_index != null) && (
              <Stat label="Sun" value={`${num(latest.solar_wm2)} W/m²`} sub={`UV index ${num(latest.uv_index)}`} />
            )}
          </section>

          <section className="charts">
            <Chart title="Temperature" unit="°F" minStep={1} rows={rows} series={[
              { key: 'temp_f', name: 'Temp', color: 'var(--c1)' },
              { key: 'dewpoint_f', name: 'Dew point', color: 'var(--c2)' },
            ]} />
            <Chart title="Wind" unit="mph" minStep={1} fromZero rows={rows} series={[
              { key: 'wind_speed_mph', name: 'Speed', color: 'var(--c2)' },
              { key: 'wind_gust_mph', name: 'Gust', color: 'var(--c3)' },
            ]} />
            <Chart title="Pressure" unit="inHg" digits={2} minStep={0.02} rows={rows} series={[
              { key: 'pressure_inhg', name: 'Pressure', color: 'var(--c4)' },
            ]} />
            <Chart title="Rain" unit="in" digits={2} minStep={0.05} fromZero area rows={rows} series={[
              { key: 'precip_total_in', name: 'Daily total', color: 'var(--c2)' },
            ]} />
          </section>
        </>
      )}
    </main>
  )
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="card stat">
      <span className="label">{label}</span>
      <span className="value">{value}</span>
      <span className="muted">{sub}</span>
    </div>
  )
}
