import { italianOccasions } from '@/features/events/occasions'
import { addDays } from '@/lib/rome-time'
import { SOCIAL_CHANNELS, STATE_LABEL, type SocialChannel, type SocialPostState } from './channels'

// The calendar of the posts (tappa 16, Task 2), pure: the days of a month or a week, the occasions inside them and
// the filters of the address, shared with the Excel file.

export type SocialView = 'mese' | 'settimana' | 'elenco'

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/
const DAY = /^\d{4}-\d{2}-\d{2}$/
const UUID = /^[0-9a-f-]{36}$/i
const str = (v: unknown) => (typeof v === 'string' ? v : Array.isArray(v) && typeof v[0] === 'string' ? v[0] : '')

/** Monday of the week of a day. */
export function mondayOf(day: string): string {
  const wd = (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7
  return addDays(day, -wd)
}

export function monthStart(month: string): string {
  return `${month}-01`
}

export function nextMonth(month: string, n = 1): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return d.toISOString().slice(0, 7)
}

/** The cells of a month from Monday: null before the first day and after the last. */
export function monthCells(month: string): (string | null)[] {
  const first = monthStart(month)
  const lead = (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7
  const [y, m] = month.split('-').map(Number)
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)]
  while (cells.length % 7) cells.push(null)
  return cells
}

export const weekDays = (monday: string) => Array.from({ length: 7 }, (_, i) => addDays(monday, i))

/** The days shown, [from, to) in Rome days. */
export function rangeOf(view: SocialView, anchor: string): { from: string; to: string } {
  if (view === 'settimana') {
    const from = mondayOf(anchor)
    return { from, to: addDays(from, 7) }
  }
  const month = anchor.slice(0, 7)
  return { from: monthStart(month), to: monthStart(nextMonth(month)) }
}

export type CalendarOccasion = { key: string; name: string; date: string; own: boolean }

/** The Italian occasions and those of the business between two days, [from, to). */
export function occasionsBetween(own: { name: string; month: number; day: number }[], from: string, to: string): CalendarOccasion[] {
  const years = [...new Set([Number(from.slice(0, 4)), Number(addDays(to, -1).slice(0, 4))])]
  const out: CalendarOccasion[] = []
  for (const y of years) {
    for (const o of italianOccasions(y)) out.push({ key: o.key, name: o.name, date: o.date, own: false })
    for (const o of own) {
      const date = `${y}-${String(o.month).padStart(2, '0')}-${String(o.day).padStart(2, '0')}`
      // 29 February in a year that does not have it: the 28th.
      const real = new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) === date ? date : `${y}-02-28`
      out.push({ key: `own:${o.name}`, name: o.name, date: real, own: true })
    }
  }
  return out.filter(o => o.date >= from && o.date < to).sort((a, b) => a.date.localeCompare(b.date))
}

/** The address of "Prepara un post" for an occasion. */
export const occasionPostHref = (o: { key: string; name: string; date: string }) =>
  `/social/nuovo?${new URLSearchParams({ occasione: o.name, data: o.date, chiave: o.key }).toString()}`

// --- Filters ---------------------------------------------------------------------------------------------------------

export type SocialFilters = {
  channel: SocialChannel | null
  state: SocialPostState | null
  ownerUserId: string | null
  from: string | null
  to: string | null
  q: string | null
}

const STATES = Object.keys(STATE_LABEL) as SocialPostState[]

export function socialFilters(sp: Record<string, unknown>): SocialFilters {
  const channel = str(sp.canale)
  const state = str(sp.stato)
  const owner = str(sp.responsabile)
  return {
    channel: (SOCIAL_CHANNELS as readonly string[]).includes(channel) ? (channel as SocialChannel) : null,
    state: (STATES as string[]).includes(state) ? (state as SocialPostState) : null,
    ownerUserId: UUID.test(owner) ? owner : null,
    from: DAY.test(str(sp.dal)) ? str(sp.dal) : null,
    to: DAY.test(str(sp.al)) ? str(sp.al) : null,
    q: str(sp.cerca).trim().slice(0, 100) || null,
  }
}

export function socialQuery(f: Partial<SocialFilters>, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams()
  if (f.channel) p.set('canale', f.channel)
  if (f.state) p.set('stato', f.state)
  if (f.ownerUserId) p.set('responsabile', f.ownerUserId)
  if (f.from) p.set('dal', f.from)
  if (f.to) p.set('al', f.to)
  if (f.q) p.set('cerca', f.q)
  for (const [k, v] of Object.entries(extra)) p.set(k, v)
  const s = p.toString()
  return s ? `?${s}` : ''
}

export const parseView = (v: unknown): SocialView => (v === 'settimana' || v === 'elenco' ? v : 'mese')
export const parseAnchor = (sp: Record<string, unknown>, today: string): string => {
  const m = str(sp.mese)
  if (MONTH.test(m)) return `${m}-01`
  const d = str(sp.giorno)
  return DAY.test(d) ? d : today
}

export { STATES as SOCIAL_STATES }
