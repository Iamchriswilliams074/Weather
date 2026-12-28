import { useEffect, useState } from 'react'
import { fetchAlerts, fetchForecast, RADAR, RADAR_PAGE, symbol, toDays, type Alert, type Period } from '../lib/nws'
import { num } from '../lib/format'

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
                    <span aria-hidden="true">{symbol(d.text)}</span> {d.name}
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
