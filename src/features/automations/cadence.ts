import { z } from 'zod'
import { romeLocalToUtc, utcToRomeLocal } from '@/lib/rome-time'

// When each issue of a newsletter leaves (design 2026-11-02 §6.6): every week, or every month on the n-th weekday
// or on a day of the month, at a time of Rome. The audience is the start of the newsletter (lists and segments).

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Ora nel formato 10:00')
const weekday = z.number().int().min(1).max(7)
const prepare = z.number().int().min(1).max(14).default(3)

export const scheduleSchema = z.union([
  z.object({ every: z.literal('week'), weekday, time: hhmm, prepareDaysBefore: prepare }),
  z.object({
    every: z.literal('month'),
    nth: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal('last')]),
    weekday,
    time: hhmm,
    prepareDaysBefore: prepare,
  }),
  z.object({ every: z.literal('month'), day: z.number().int().min(1).max(28), time: hhmm, prepareDaysBefore: prepare }),
])
export type Schedule = z.infer<typeof scheduleSchema>

const DAY_NAMES = ['', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica']
const NTH = { 1: 'primo', 2: 'secondo', 3: 'terzo', 4: 'quarto', last: 'ultimo' } as const

/** The cadence in words: "Ogni martedì alle 10:00", "Il primo lunedì del mese alle 10:00", "Il 15 di ogni mese alle 9:00". */
export function describeSchedule(s: Schedule): string {
  if (s.every === 'week') return `Ogni ${DAY_NAMES[s.weekday]} alle ${s.time}`
  if ('day' in s) return `Il ${s.day} di ogni mese alle ${s.time}`
  return `${s.nth === 'last' ? 'L’ultimo' : `Il ${NTH[s.nth]}`} ${DAY_NAMES[s.weekday]} del mese alle ${s.time}`
}

const civil = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d))
const isoDay = (date: Date) => date.toISOString().slice(0, 10)

function matches(s: Schedule, date: Date): boolean {
  const wd = date.getUTCDay() === 0 ? 7 : date.getUTCDay()
  const d = date.getUTCDate()
  if (s.every === 'week') return wd === s.weekday
  if ('day' in s) return d === s.day
  if (wd !== s.weekday) return false
  const daysInMonth = civil(date.getUTCFullYear(), date.getUTCMonth() + 2, 0).getUTCDate()
  return s.nth === 'last' ? d + 7 > daysInMonth : Math.ceil(d / 7) === s.nth
}

/** The first issue strictly after `after`, as an instant (the time is Rome time, summer time included). */
export function nextIssueAt(s: Schedule, after: Date): Date {
  const [y, m, d] = utcToRomeLocal(after).slice(0, 10).split('-').map(Number)
  for (let add = 0; add < 400; add++) {
    const day = civil(y, m, d + add)
    if (!matches(s, day)) continue
    const at = romeLocalToUtc(`${isoDay(day)}T${s.time}`)
    if (at.getTime() > after.getTime()) return at
  }
  throw new Error('Nessuna uscita trovata per questa cadenza')
}
