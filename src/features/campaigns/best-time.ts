import { addDays, romeDay, romeLocalToUtc, utcToRomeLocal } from '@/lib/rome-time'

// Orario consigliato (plan tappa 11, choice 3A): the day of the week and the hour when the people of the business
// clicked most in the last 6 months, with at least 200 clicks; otherwise Tuesday to Thursday at 10. Always inside
// the window of the promotional emails. Pure: the query that counts the clicks is in send-time.ts.

export const MIN_CLICKS = 200
const WEEKDAYS = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato']

/** Clicks by day of the week (0 = Sunday, Rome) and hour (Rome). */
export type ClickCell = { dow: number; hour: number; clicks: number }
export type SendAdvice = { at: Date; local: string; why: string; fromClicks: boolean }

const dowOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay()

/** The next day (from tomorrow if today's hour has passed) that is one of `days`, at `hour` Rome time. */
function nextAt(now: Date, days: number[], hour: number): Date {
  const today = romeDay(now)
  for (let i = 0; i < 8; i++) {
    const day = addDays(today, i)
    if (!days.includes(dowOf(day))) continue
    const at = romeLocalToUtc(`${day}T${String(hour).padStart(2, '0')}:00`)
    if (at.getTime() > now.getTime() + 15 * 60_000) return at
  }
  return romeLocalToUtc(`${addDays(today, 1)}T${String(hour).padStart(2, '0')}:00`)
}

export function adviseSendTime(cells: ClickCell[], window: { from: number; to: number }, now = new Date()): SendAdvice {
  const inside = cells.filter(c => c.hour >= window.from && c.hour < window.to)
  const total = inside.reduce((n, c) => n + c.clicks, 0)
  if (total >= MIN_CLICKS) {
    const best = [...inside].sort((a, b) => b.clicks - a.clicks || a.dow - b.dow || a.hour - b.hour)[0]
    const at = nextAt(now, [best.dow], best.hour)
    return { at, local: utcToRomeLocal(at), fromClicks: true, why: `I tuoi clienti cliccano di più il ${WEEKDAYS[best.dow]} verso le ${best.hour}.` }
  }
  const hour = Math.min(Math.max(10, window.from), window.to - 1)
  const at = nextAt(now, [2, 3, 4], hour)
  return { at, local: utcToRomeLocal(at), fromClicks: false, why: `Di solito le email si leggono di più dal martedì al giovedì, verso le ${hour}.` }
}
