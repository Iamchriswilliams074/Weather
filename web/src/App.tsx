import { useEffect, useMemo, useState } from 'react'
import { Chart } from './components/Chart'
import { Alerts, Forecast, Hourly } from './components/Forecast'
import { WeatherTables } from './components/WeatherTables'
import { fetchDays, fetchObservations, fetchRecentObservations, isDemo, STATION_ID, STATION_NAME, type Day, type Observation } from './lib/data'
import { ago, compass, num, pressureTrend } from './lib/format'

const YEAR_HOURS = 24 * 365
const RANGES = [
  { label: '24h', hours: 24 },
  { label: '7d', hours: 24 * 7 },
  { label: '30d', hours: 24 * 30 },
  { label: '1y', hours: YEAR_HOURS },
]
const REFRESH_MS = 5 * 60_000

type View = { hours: number; rows: Observation[]; allDays: Day[] }

export default function App() {
  const [hours, setHours] = useState(24)
  const [view, setView] = useState<View>({ hours: 24, rows: [], allDays: [] })
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // Ignore a slow answer for a range the user has already left.
    let current = true
    const load = async () => {
      try {
        const yearly = hours === YEAR_HOURS
        const [rows, allDays] = await Promise.all([
          fetchObservations(yearly ? 24 : hours),
          fetchDays(366),
        ])
        if (!current) return
        setView({ hours, rows, allDays })
        setError(null)
      } catch (e) {
        if (current) setError(e instanceof Error ? e.message : String(e))
      } finally {
        if (current) setLoading(false)
      }
    }
    load()
    const id = setInterval(load, REFRESH_MS)
    return () => {
      current = false
      clearInterval(id)
    }
  }, [hours])

  const [recent, setRecent] = useState<Observation[]>([])
  const [liveError, setLiveError] = useState(false)
  useEffect(() => {
    let active = true
    let busy = false
    let buffer: Observation[] = []
    const refresh = async () => {
      if (!active || busy || document.visibilityState !== 'visible') return
      busy = true
      try {
        const fresh = await fetchRecentObservations(buffer.at(-1)?.observed_at)
        buffer = [...buffer, ...fresh].slice(-120)
        if (active) { setRecent([...buffer]); setLiveError(false) }
      } catch {
        if (active) { setLiveError(true); setRecent([...buffer]) }
      } finally { busy = false }
    }
    void refresh()
    const id = setInterval(refresh, 30_000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    window.addEventListener('pageshow', refresh)
    return () => {
      active = false
      clearInterval(id)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('pageshow', refresh)
    }
  }, [])

  const { rows, allDays } = view
  const days = view.hours === YEAR_HOURS ? allDays : null
  const historyLatest = rows[rows.length - 1]
  const liveLatest = recent.at(-1)
  const latest = liveLatest && (!historyLatest || liveLatest.observed_at >= historyLatest.observed_at) ? liveLatest : historyLatest
  const stats = useMemo(() => {
    const nums = (list: (number | null)[]) => list.filter((v): v is number => v != null)
    const highs = nums(days ? days.map((d) => d.temp_high_f) : rows.map((r) => r.temp_f))
    const lows = nums(days ? days.map((d) => d.temp_low_f) : rows.map((r) => r.temp_f))
    const gusts = nums(days ? days.map((d) => d.gust_max_mph) : rows.map((r) => r.wind_gust_mph))
    return {
      hi: highs.length ? Math.max(...highs) : null,
      lo: lows.length ? Math.min(...lows) : null,
      maxGust: gusts.length ? Math.max(...gusts) : null,
      trend: pressureTrend(rows),
    }
  }, [rows, days])

  const age = latest ? Date.now() - new Date(latest.observed_at).getTime() : 0
  const stale = age > 10 * 60_000
  const offline = age > 30 * 60_000

  return (
    <main>
      <header className="top">
        <div>
          <h1>{STATION_NAME}</h1>
          <p className="muted">
            Station {STATION_ID}
            {latest && <> · updated {ago(latest.observed_at)}</>}
            {stale && <span className="badge warn">{offline ? "Station may be offline" : "Readings are stale"}</span>}
            {liveError && <span className="badge warn">Live refresh failed</span>}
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

      <Alerts />
      {error && <div className="card error">Couldn't load data: {error}</div>}
      {!error && !loading && !latest && (
        <div className="card">No readings yet. Once the ingest job runs, data will show up here.</div>
      )}

      {latest && (
          <section className="now">
            <div className="card hero">
              <span className="label">Temperature</span>
              <span className="big">{num(latest.temp_f, 1)}°</span>
              <span className="muted">
                {RANGES.find((r) => r.hours === view.hours)?.label} high {num(stats.hi)}° / low {num(stats.lo)}°
              </span>
            </div>
            <Stat label="Feels like" value={`${num(latest.feels_like_f)}°`} sub={feelsNote(latest)} />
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
      )}

      <Hourly readings={recent.length ? recent : rows.slice(-120)} />
      <Forecast />

      {latest && (
        <>
          <section className="charts">
            {days ? <DailyCharts days={days} /> : (<>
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
            </>)}
          </section>
          <WeatherTables days={allDays} count={Math.max(7, view.hours / 24)} monthly={days != null} />
        </>
      )}
      <footer><a href="?page=health">Station health</a></footer>
    </main>
  )
}

function feelsNote({ temp_f, feels_like_f }: Observation) {
  if (temp_f == null || feels_like_f == null) return 'No outdoor reading'
  if (Math.abs(feels_like_f - temp_f) < 0.5) return 'Same as the temperature'
  return feels_like_f < temp_f ? 'Wind chill' : 'Heat index'
}

function DailyCharts({ days }: { days: Day[] }) {
  if (!days.length) return <div className="card">No daily summaries yet.</div>
  return (
    <>
      <Chart daily title="Temperature" unit="°F" minStep={5} rows={days} series={[
        { key: 'temp_high_f', name: 'High', color: 'var(--c1)' },
        { key: 'temp_low_f', name: 'Low', color: 'var(--c2)' },
      ]} />
      <Chart daily title="Wind" unit="mph" minStep={1} fromZero rows={days} series={[
        { key: 'wind_avg_mph', name: 'Average', color: 'var(--c2)' },
        { key: 'gust_max_mph', name: 'Strongest gust', color: 'var(--c3)' },
      ]} />
      <Chart daily title="Pressure" unit="inHg" digits={2} minStep={0.02} rows={days} series={[
        { key: 'pressure_avg', name: 'Daily average', color: 'var(--c4)' },
      ]} />
      <Chart daily bars title="Rain" unit="in" digits={2} minStep={0.05} fromZero rows={days} series={[
        { key: 'rain_total_in', name: 'Daily total', color: 'var(--c2)' },
      ]} />
    </>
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
