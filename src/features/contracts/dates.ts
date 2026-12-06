// The calendar of a contract (tappa 14), pure so that it is tested on its own: value per year and in all, the state
// shown to the user, the dates of a renewal and the alerts due on a day. Days are Rome calendar days, "YYYY-MM-DD".

import type { ContractFrequency, ContractStatus } from '@/db/schema/contracts'

export type ContractDates = {
  status: ContractStatus
  startsOn: string
  endsOn: string | null
  tacitRenewal: boolean
  renewalMonths: number | null
  noticeDays: number
  alertDays: number[]
  noticeAlertDays: number | null
  valueCents: number
  frequency: ContractFrequency
}

/** What the lists show: two states more than the table ("in scadenza", "da rinnovare"). */
export type ContractState = 'draft' | 'active' | 'expiring' | 'to_renew' | 'expired' | 'cancelled'

export const STATE_LABEL: Record<ContractState, string> = {
  draft: 'Bozza',
  active: 'Attivo',
  expiring: 'In scadenza',
  to_renew: 'Da rinnovare',
  expired: 'Scaduto',
  cancelled: 'Disdetto',
}

export const FREQUENCY_LABEL: Record<ContractFrequency, string> = { once: 'una volta', month: 'al mese', year: 'all’anno' }

/** The types offered at first; the business can write others. */
export const CONTRACT_KINDS = ['Manutenzione', 'Assistenza', 'Abbonamento', 'Affitto', 'Consulenza', 'Altro'] as const

/** "Expiring" from this many days before the end, when the contract has no alert further away. */
export const EXPIRING_DAYS = 30

const parse = (day: string) => {
  const [y, m, d] = day.split('-').map(Number)
  return { y, m, d }
}
const iso = (t: number) => new Date(t).toISOString().slice(0, 10)

export function addDays(day: string, days: number): string {
  const { y, m, d } = parse(day)
  return iso(Date.UTC(y, m - 1, d + days))
}

/** Whole days from `a` to `b` (positive when b is later). */
export function daysBetween(a: string, b: string): number {
  const x = parse(a)
  const y = parse(b)
  return Math.round((Date.UTC(y.y, y.m - 1, y.d) - Date.UTC(x.y, x.m - 1, x.d)) / 86_400_000)
}

/** The same day `months` later; the 31st of a shorter month becomes its last day (31 Jan + 1 = 28/29 Feb). */
export function addMonths(day: string, months: number): string {
  const { y, m, d } = parse(day)
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate()
  return iso(Date.UTC(y, m - 1 + months, Math.min(d, last)))
}

/** The end of a contract that starts on `start` and lasts `months` months: the day before the same day. */
export function endAfter(start: string, months: number): string {
  return addDays(addMonths(start, months), -1)
}

/** How many whole months a contract lasts (1 Jan – 31 Dec = 12), at least 1. */
export function durationMonths(start: string, end: string): number {
  const after = addDays(end, 1)
  const a = parse(start)
  const b = parse(after)
  let months = (b.y - a.y) * 12 + (b.m - a.m)
  if (b.d < a.d && addMonths(start, months) > after) months -= 1
  return Math.max(1, months)
}

/** Value per year of a recurring contract (once: null, counted apart). */
export function annualCents(c: Pick<ContractDates, 'valueCents' | 'frequency'>): number | null {
  return c.frequency === 'month' ? c.valueCents * 12 : c.frequency === 'year' ? c.valueCents : null
}

/** Value from start to end; null for a recurring contract without an end. */
export function totalCents(c: Pick<ContractDates, 'valueCents' | 'frequency' | 'startsOn' | 'endsOn'>): number | null {
  if (c.frequency === 'once') return c.valueCents
  if (!c.endsOn) return null
  const months = durationMonths(c.startsOn, c.endsOn)
  return c.frequency === 'month' ? c.valueCents * months : Math.round((c.valueCents * months) / 12)
}

/** The last day a cancellation can arrive, when the contract renews by itself. */
export function noticeDeadline(c: Pick<ContractDates, 'endsOn' | 'noticeDays' | 'tacitRenewal'>): string | null {
  return c.tacitRenewal && c.endsOn ? addDays(c.endsOn, -c.noticeDays) : null
}

export function contractState(c: Pick<ContractDates, 'status' | 'endsOn' | 'tacitRenewal' | 'alertDays'>, today: string): ContractState {
  if (c.status !== 'active') return c.status
  if (!c.endsOn) return 'active'
  if (today > c.endsOn) return c.tacitRenewal ? 'to_renew' : 'expired'
  const window = Math.max(EXPIRING_DAYS, ...c.alertDays)
  return daysBetween(today, c.endsOn) <= window ? 'expiring' : 'active'
}

/** "Rinnova" (choice 4B, a click): the next period starts the day after the end and lasts the renewal or the contract. */
export function renewedDates(c: Pick<ContractDates, 'startsOn' | 'endsOn' | 'renewalMonths'>): { startsOn: string; endsOn: string } | null {
  if (!c.endsOn) return null
  const months = c.renewalMonths ?? durationMonths(c.startsOn, c.endsOn)
  const startsOn = addDays(c.endsOn, 1)
  return { startsOn, endsOn: endAfter(startsOn, months) }
}

export type DueAlert =
  | { kind: 'alert_end'; key: string; days: number; endsOn: string }
  | { kind: 'alert_notice'; key: string; deadline: string }
  | { kind: 'alert_renew'; key: string; endsOn: string }
  | { kind: 'expired'; key: string; endsOn: string }

/**
 * What the morning work does for one contract today. Only the nearest alert whose day has come fires (a contract
 * written 10 days before its end gets the 30-day alert, not also the 60): its key makes it fire once only.
 */
export function dueAlerts(c: ContractDates, today: string): DueAlert[] {
  if (c.status !== 'active' || !c.endsOn) return []
  const out: DueAlert[] = []
  if (today > c.endsOn) {
    out.push(c.tacitRenewal ? { kind: 'alert_renew', key: `renew:${c.endsOn}`, endsOn: c.endsOn } : { kind: 'expired', key: `expired:${c.endsOn}`, endsOn: c.endsOn })
    return out
  }
  const left = daysBetween(today, c.endsOn)
  const reached = c.alertDays.filter(d => d >= left).sort((a, b) => a - b)
  if (reached.length) out.push({ kind: 'alert_end', key: `end:${reached[0]}:${c.endsOn}`, days: reached[0], endsOn: c.endsOn })
  const deadline = noticeDeadline(c)
  if (deadline && c.noticeDays > 0 && c.noticeAlertDays !== null && today <= deadline && daysBetween(today, deadline) <= c.noticeAlertDays)
    out.push({ kind: 'alert_notice', key: `notice:${deadline}`, deadline })
  return out
}

/** "12 marzo 2027". */
export function longDay(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}
