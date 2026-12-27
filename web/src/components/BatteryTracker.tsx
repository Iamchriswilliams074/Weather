import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { addEvent, batteryStatus, fetchEvents, removeEvent, type BatteryType, type StationEvent } from '../lib/events'
import { num } from '../lib/format'

/** Current local time in the form a datetime-local input expects. */
const localNow = () => {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}
const when = (iso: string) =>
  new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })

export function BatteryTracker() {
  const [events, setEvents] = useState<StationEvent[] | null>(null)
  const [adding, setAdding] = useState<StationEvent['kind'] | null>(null)
  const [time, setTime] = useState('')
  const [type, setType] = useState<BatteryType>('alkaline')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = useCallback(async (action?: () => Promise<void>) => {
    setBusy(true)
    try {
      await action?.()
      setEvents(await fetchEvents())
      setError(null)
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    fetchEvents().then(setEvents, (e) => setError(e instanceof Error ? e.message : String(e)))
  }, [])

  const open = (kind: StationEvent['kind']) => {
    setTime(localNow())
    setAdding(kind)
  }
  const save = async (e: FormEvent) => {
    e.preventDefault()
    const event = {
      kind: adding!,
      happened_at: new Date(time).toISOString(),
      battery_type: adding === 'battery' ? type : null,
    }
    if (await run(() => addEvent(event))) setAdding(null)
  }
  const remove = (e: StationEvent) => {
    if (window.confirm(`Remove this entry from ${when(e.happened_at)}?`)) void run(() => removeEvent(e.id))
  }

  const status = events && batteryStatus(events)
  return (
    <section className="card list">
      <h2>Outdoor sensor batteries</h2>
      {status && (
        <p>
          <strong className={`advice ${status.advice.level}`}>{status.advice.title}.</strong> {status.advice.detail}
          <br />
          <span className="muted">
            {status.days == null ? 'No battery change saved' : `${status.change!.battery_type} set, ${status.days} days old`}
            {' · '}
            {status.blanks} blank{status.blanks === 1 ? '' : 's'} saved
            {status.warmest != null && ` · warmest at ${num(status.warmest, 1)}°`}
          </span>
        </p>
      )}

      {adding ? (
        <form className="entry" onSubmit={save}>
          <label>
            {adding === 'blank' ? 'When did you see it?' : 'When did you change them?'}
            <input type="datetime-local" required max={localNow()} value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
          {adding === 'battery' && (
            <label>
              Battery type
              <select value={type} onChange={(e) => setType(e.target.value as BatteryType)}>
                <option value="alkaline">Alkaline (standard)</option>
                <option value="lithium">Lithium</option>
              </select>
            </label>
          )}
          <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
          <button type="button" className="plain" onClick={() => setAdding(null)}>Cancel</button>
        </form>
      ) : (
        <div className="entry">
          <button className="primary" disabled={!events} onClick={() => open('blank')}>Outdoor numbers went blank</button>
          <button className="plain" disabled={!events} onClick={() => open('battery')}>Changed batteries</button>
        </div>
      )}
      {error && <p className="problem" role="alert">{error}</p>}

      <ul>
        {events?.map((e) => (
          <li key={e.id}>
            <span>{e.kind === 'blank' ? 'Went blank' : `Changed batteries (${e.battery_type})`}</span>
            <span className="muted">
              {when(e.happened_at)}
              {e.kind === 'blank' && ` · ${e.temp_f == null ? 'temperature unknown' : `${num(e.temp_f, 1)}°`}`}
              {' · '}
              <button className="link" disabled={busy} onClick={() => remove(e)}>Remove</button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
