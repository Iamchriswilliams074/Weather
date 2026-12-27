import { supabase } from './data'

export type BatteryType = 'alkaline' | 'lithium'
export type StationEvent = {
  id: number
  kind: 'blank' | 'battery'
  happened_at: string
  battery_type: BatteryType | null
  temp_f: number | null
}

let demo: StationEvent[] = [
  { id: 1, kind: 'battery', happened_at: new Date(Date.now() - 32 * 86_400_000).toISOString(), battery_type: 'alkaline', temp_f: 61.8 },
  { id: 2, kind: 'blank', happened_at: new Date(Date.now() - 7 * 86_400_000).toISOString(), battery_type: null, temp_f: 25.9 },
]

export async function fetchEvents(): Promise<StationEvent[]> {
  if (!supabase) return [...demo].sort((a, b) => b.happened_at.localeCompare(a.happened_at))
  const { data, error } = await supabase
    .from('station_events')
    .select('id,kind,happened_at,battery_type,temp_f')
    .order('happened_at', { ascending: false })
  if (error) throw new Error(error.message)
  return data as StationEvent[]
}

export async function addEvent(event: Pick<StationEvent, 'kind' | 'happened_at' | 'battery_type'>) {
  if (!supabase) {
    demo = [...demo, { ...event, id: Date.now(), temp_f: 28.4 }]
    return
  }
  const { error } = await supabase.from('station_events').insert(event)
  if (error) throw new Error(error.code === '23505' ? 'That time is already saved.' : error.message)
}

export async function removeEvent(id: number) {
  if (!supabase) {
    demo = demo.filter((e) => e.id !== id)
    return
  }
  const { error } = await supabase.from('station_events').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

export type Advice = { level: 'good' | 'watch' | 'bad'; title: string; detail: string }

/** The warmer it is when the outdoor numbers go blank, the weaker the batteries. */
export function batteryStatus(events: StationEvent[], now = Date.now()) {
  const newestFirst = [...events].sort((a, b) => b.happened_at.localeCompare(a.happened_at))
  const change = newestFirst.find((e) => e.kind === 'battery') ?? null
  const blanks = newestFirst.filter((e) => e.kind === 'blank' && (!change || e.happened_at > change.happened_at))
  const temps = blanks.map((e) => e.temp_f).filter((t): t is number => t != null)
  const warmest = temps.length ? Math.max(...temps) : null
  const days = change ? Math.floor((now - new Date(change.happened_at).getTime()) / 86_400_000) : null

  let advice: Advice
  if (warmest != null && warmest >= 40) {
    advice = { level: 'bad', title: 'Change the batteries soon', detail: 'The outdoor numbers have gone blank in mild weather.' }
  } else if (temps.filter((t) => t >= 30).length >= 2) {
    advice = { level: 'watch', title: 'Plan a battery change', detail: 'The outdoor numbers have gone blank at 30° or above more than once.' }
  } else if (days != null && days >= 120 && change?.battery_type === 'alkaline') {
    advice = { level: 'watch', title: 'Plan a battery change', detail: 'Earlier alkaline sets lasted about 5 months.' }
  } else if (blanks.length) {
    advice = { level: 'watch', title: 'Keep watching', detail: 'Save each blank you see. Rising temperatures mean the batteries are fading.' }
  } else {
    advice = { level: 'good', title: 'No change needed yet', detail: 'No blank screens saved since the last battery change.' }
  }
  return { change, days, blanks: blanks.length, warmest, advice }
}
