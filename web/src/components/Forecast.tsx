import { useEffect, useState } from 'react'
import { feelsLike, fetchAlerts, fetchForecast, fetchHourly, nextHours, RADAR, RADAR_PAGE, symbol, toDays, type Alert, type Hour, type Period } from '../lib/nws'
import { num } from '../lib/format'
import { localTemperature } from '../lib/localForecast'
import type { Observation } from '../lib/data'

const MINUTE = 60_000

/** Loads now and then on a timer. Keeps the last answer if a later refresh fails. */
function useRefreshed<T>(load: () => Promise<T>, every: number) {
  const [state, setState] = useState<{ data: T | null; failed: boolean }>({ data: null, failed: false })
  useEffect(() => {
    let current = true
    const run = () =>
      load().then(
        (data) => current && setState({ data, failed: false }),
        () => current && setState((s) => ({ ...s, failed: true })),
      )
    run()
    const id = setInterval(run, every)
    return () => {
      current = false
      clearInterval(id)
    }
  }, [load, every])
  return state
}

const until = (iso: string) => new Date(iso).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })

export function Alerts() {
  const { data, failed } = useRefreshed<Alert[]>(fetchAlerts, 2 * MINUTE)
  return (
    <>
      {failed && (
        <p className="card notice">
          Couldn't check for weather alerts. See <a href="https://www.weather.gov/mrx/">weather.gov</a>.
        </p>
      )}
      {data?.map((a) => (
        <details key={a.id} className={`card alert ${/Extreme|Severe/.test(a.severity) ? 'severe' : ''}`}>
          <summary><strong>{a.event}</strong> until {until(a.ends ?? a.expires)}</summary>
          <p>{a.description}</p>
          {a.instruction && <p>{a.instruction}</p>}
        </details>
      ))}
    </>
  )
}

const hour = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric' })

/** One line on rain: NWS forecasts hour by hour, not minute by minute. */
function rainOutlook(hours: Hour[]) {
  const wet = hours.findIndex((h) => (h.probabilityOfPrecipitation?.value ?? 0) >= 15)
  if (wet < 0) return `No rain expected in the next ${hours.length} hours`
  const peak = Math.max(...hours.map((h) => h.probabilityOfPrecipitation?.value ?? 0))
  return `Rain or snow possible ${wet === 0 ? 'this hour' : `from ${hour(hours[wet].startTime)}`}, up to ${peak}% chance`
}

export function Hourly({ readings }: { readings: Observation[] }) {
  const [local, setLocal] = useState(true)
  const { data, failed } = useRefreshed<Hour[]>(fetchHourly, 15 * MINUTE)
  const hours = data ? nextHours(data, 8) : []
  return (
    <section className="card hourly">
      <h2>Next few hours</h2>
      <label><input type="checkbox" checked={local} onChange={e => setLocal(e.target.checked)} /> Station-adjusted temperature</label>
      <p className="muted">Local estimates taper toward NWS over six hours; rain and alerts remain official NWS. Unavailable corrections use NWS.</p>
      <p className="muted">
        {hours.length ? rainOutlook(hours) : failed ? "The hourly forecast isn't available right now." : 'Loading…'}
      </p>
      {hours.length > 0 && (
        <ol tabIndex={0} aria-label="Hourly forecast">
          {hours.map((h, i) => {
              const latest = readings.at(-1)
              const actual = i === 0 && latest?.temp_f != null && Date.parse(latest.observed_at) <= Date.now() + MINUTE && Date.now() - Date.parse(latest.observed_at) <= 10 * MINUTE ? Math.round(latest.temp_f) : null
              const adjusted = local && data ? localTemperature(data, readings, Math.max(Date.now(), Date.parse(h.startTime))) : null
              const temperature = local ? actual ?? adjusted ?? h.temperature : h.temperature
              return (
            <li key={h.startTime} title={h.shortForecast}>
              <span className="muted">{i === 0 ? 'Now' : hour(h.startTime)}</span>
              <span className="symbol" role="img" aria-label={h.shortForecast}>{symbol(h.shortForecast, h.isDaytime)}</span>
              <strong>{num(temperature)}°</strong>
              {local && (actual != null || adjusted != null) && <span className="muted">{actual != null ? 'Station actual' : 'Local estimate'} · NWS {num(h.temperature)}°</span>}
              <span className="muted">Feels {num(feelsLike({ ...h, temperature }))}°</span>
              <span className="rain">{h.probabilityOfPrecipitation?.value ?? 0}% rain</span>
            </li>
              )
            })}
        </ol>
      )}
    </section>
  )
}

export function Forecast() {
  const { data, failed } = useRefreshed<Period[]>(fetchForecast, 30 * MINUTE)
  const [tick, setTick] = useState(0)
  const [radarFailed, setRadarFailed] = useState(false)
  useEffect(() => {
    const id = setInterval(() => {
      setTick((t) => t + 1)
      setRadarFailed(false)
    }, 5 * MINUTE)
    return () => clearInterval(id)
  }, [])
  const days = data ? toDays(data) : []

  return (
    <section className="charts forecast">
      <div className="card">
        <h2>Forecast</h2>
        {!days.length && <p className="muted">{failed ? "The forecast isn't available right now." : 'Loading…'}</p>}
        {days.length > 0 && (
          <table>
            <thead><tr><th>Day</th><th>High</th><th>Low</th><th>Rain</th></tr></thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.name}>
                  <th scope="row">
                    <span aria-hidden="true">{symbol(d.text, d.high != null)}</span> {d.name}
                    <small>{d.text}</small>
                  </th>
                  <td>{d.high == null ? '—' : `${num(d.high)}°`}</td>
                  <td>{d.low == null ? '—' : `${num(d.low)}°`}</td>
                  <td>{d.rain}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div className="card">
        <h2>Radar</h2>
        {radarFailed ? (
          <p className="muted">The radar image isn't available right now.</p>
        ) : (
          <a href={RADAR_PAGE}>
            <img
              className="radar"
              src={`https://radar.weather.gov/ridge/standard/${RADAR}_loop.gif?t=${tick}`}
              alt="Animated radar map covering Chattanooga, Huntsville, Nashville and Atlanta"
              width={600}
              height={550}
              onError={() => setRadarFailed(true)}
            />
          </a>
        )}
        <p className="muted">Tap the map for the full NWS radar. Forecast and radar: National Weather Service.</p>
      </div>
    </section>
  )
}
