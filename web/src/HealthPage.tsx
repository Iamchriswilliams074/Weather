import { useEffect, useState, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { BatteryTracker } from './components/BatteryTracker'
import { isDemo, STATION_NAME, supabase } from './lib/data'
import { ago, num } from './lib/format'
import { duration, EXPECTED_7D, fetchHealth, type Health, type Outage } from './lib/health'

const REFRESH_MS = 5 * 60_000

export default function HealthPage() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(isDemo)

  useEffect(() => {
    if (!supabase) return
    // Fires once at start-up, after any sign-in link in the address has been processed.
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      setReady(true)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const signedIn = isDemo || session !== null
  return (
    <main>
      <header className="top">
        <div>
          <h1>Station health</h1>
          <p className="muted">
            {STATION_NAME} · <a href="./">Back to weather</a>
            {isDemo && <span className="badge">Demo data</span>}
          </p>
        </div>
        {session && <button className="plain" onClick={() => supabase?.auth.signOut()}>Sign out</button>}
      </header>
      {ready && (signedIn ? <Report key={session?.user.id} /> : <SignIn />)}
    </main>
  )
}

function SignIn() {
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [error, setError] = useState<string | null>(() => {
    const text = new URLSearchParams(window.location.hash.slice(1)).get('error_description')
    return text ? `${text}. Request a new link below.` : null
  })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setState('sending')
    setError(null)
    const { error } = await supabase!.auth.signInWithOtp({
      email: email.trim(),
      options: {
        shouldCreateUser: false,
        emailRedirectTo: `${window.location.origin}${window.location.pathname}?page=health`,
      },
    })
    if (error) setError(error.message)
    setState(error ? 'idle' : 'sent')
  }

  if (state === 'sent') {
    return <div className="card">Check your email and open the sign-in link on this device. It works once.</div>
  }
  return (
    <form className="card signin" onSubmit={submit}>
      <h2>Sign in</h2>
      <p className="muted">This page is private. We'll email you a sign-in link.</p>
      <label htmlFor="email">Email</label>
      <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <button disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : 'Email me a link'}</button>
      {error && <p className="problem" role="alert">{error}</p>}
    </form>
  )
}

function Report() {
  const [health, setHealth] = useState<Health | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    const load = () =>
      fetchHealth().then(
        (h) => { if (current) { setHealth(h); setError(null) } },
        (e) => { if (current) setError(e instanceof Error ? e.message : String(e)) },
      )
    load()
    const id = setInterval(load, REFRESH_MS)
    return () => { current = false; clearInterval(id) }
  }, [])

  if (error) return <div className="card error">{error}</div>
  if (!health) return <div className="card">Loading…</div>

  const now = health.outages.filter((o) => !o.ended)
  const stationDown = now.some((o) => o.kind === 'station')
  const outdoorDown = now.some((o) => o.kind === 'outdoor')
  const percent = (n: number) => `${Math.min(100, (n / EXPECTED_7D) * 100).toFixed(1)}%`

  return (
    <>
      <div className={`card status ${stationDown || outdoorDown ? 'bad' : 'good'}`}>
        <strong>
          {stationDown ? 'No data is arriving' : outdoorDown ? 'The outdoor sensor is silent' : 'Everything is reporting'}
        </strong>
        <span>
          {stationDown
            ? 'Check the indoor console, its power and your Wi-Fi.'
            : outdoorDown
              ? 'The console is online, so check the outdoor sensor’s batteries or signal.'
              : 'The console and the outdoor sensor are both sending readings.'}
        </span>
      </div>

      <section className="now">
        <Tile label="Last reading" value={health.last_reading ? ago(health.last_reading) : '—'} sub="From the console" />
        <Tile label="Outdoor sensor" value={health.last_outdoor_reading ? ago(health.last_outdoor_reading) : '—'} sub="Last outdoor temperature" />
        <Tile label="Received, 7 days" value={percent(health.readings_7d)} sub={`Outdoor sensor ${percent(health.outdoor_7d)}`} />
        <Tile
          label="Coldest received"
          value={health.coldest ? `${num(health.coldest.temp_f, 1)}°` : '—'}
          sub={health.coldest ? `${day(health.coldest.at)}, last 90 days` : 'Last 90 days'}
        />
      </section>

      <BatteryTracker />

      <section className="card list">
        <h2>Interruptions, last 90 days</h2>
        <p className="muted">More outdoor sensor dropouts, especially on cold nights, are the best sign its batteries are weak.</p>
        {health.outages.length === 0 && <p>None.</p>}
        <ul>
          {health.outages.map((o) => <OutageRow key={o.kind + o.started} outage={o} />)}
        </ul>
      </section>

      <section className="card list">
        <h2>Failed fetches</h2>
        {health.failures.length === 0 && <p>None recorded.</p>}
        <ul>
          {health.failures.map((f, i) => (
            <li key={i}>
              <span>{when(f.happened_at)}</span>
              <span className="muted">{f.status_code ?? 'No response'} · {f.message}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

function OutageRow({ outage: o }: { outage: Outage }) {
  return (
    <li>
      <span>
        <strong>{o.kind === 'outdoor' ? 'Outdoor sensor silent' : 'Nothing received'}</strong>
        {!o.ended && <span className="badge warn">Now</span>}
      </span>
      <span className="muted">
        {when(o.started)} · {duration(o.started, o.ended)}
        {o.temp_before != null && ` · ${num(o.temp_before, 1)}° just before`}
      </span>
    </li>
  )
}

const day = (iso: string) => new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' })
const when = (iso: string) => new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="card stat">
      <span className="label">{label}</span>
      <span className="value">{value}</span>
      <span className="muted">{sub}</span>
    </div>
  )
}
