import { stationToday, type Day } from '../lib/data'
import { num } from '../lib/format'
import { byMonth, rainTotals } from '../lib/totals'

const label = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T12:00:00`).toLocaleDateString([], options)

/** Rainfall totals, plus one row per day (or per month on the 1-year view). */
export function WeatherTables({ days, count, monthly }: { days: Day[]; count: number; monthly: boolean }) {
  const today = stationToday()
  const totals = rainTotals(days, today)
  const recent = [...days].reverse().slice(0, count)
  return (
    <section className="charts tables">
      <div className="card">
        <h2>Rainfall totals</h2>
        <table>
          <thead><tr><th>Period</th><th>Rain</th><th>Days with rain</th></tr></thead>
          <tbody>
            {totals.map((t) => (
              <tr key={t.label}>
                <th scope="row">
                  {t.label}
                  {t.missing > 0 && <small>{t.missing} day{t.missing === 1 ? '' : 's'} without data</small>}
                </th>
                <td>{t.rain == null ? '—' : `${num(t.rain, 2)} in`}</td>
                <td>{t.rain == null ? '—' : t.rainyDays}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>{monthly ? 'By month' : 'Day by day'}</h2>
        <table>
          <thead>
            <tr><th>{monthly ? 'Month' : 'Day'}</th><th>High</th><th>Low</th><th>Gust</th><th>Rain</th></tr>
          </thead>
          <tbody>
            {(monthly ? byMonth(days) : recent).map((d) => (
              <tr key={d.day}>
                <th scope="row">
                  {monthly
                    ? label(d.day, { month: 'short', year: 'numeric' })
                    : d.day === today ? 'Today' : label(d.day, { weekday: 'short', month: 'short', day: 'numeric' })}
                </th>
                <td>{num(d.temp_high_f)}°</td>
                <td>{num(d.temp_low_f)}°</td>
                <td>{num(d.gust_max_mph)} mph</td>
                <td>{num(d.rain_total_in, 2)} in</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
