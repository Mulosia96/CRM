// The calendar of occasions (design §5.10): the Italian commercial dates, kept in code, and the recurring
// dates of the business (account_occasions). Pure functions on YYYY-MM-DD days, no time zone involved.

export type Occasion = { key: string; name: string; date: string }
export type UpcomingOccasion = { name: string; date: string; daysLeft: number; own: boolean }

const DAY = 86_400_000
const pad = (n: number) => String(n).padStart(2, '0')
const ymd = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
const utc = (year: number, month: number, day: number) => new Date(Date.UTC(year, month - 1, day))
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY)

/** Easter Sunday (anonymous Gregorian algorithm of Meeus/Jones/Butcher), at midnight UTC. */
export function easter(year: number): Date {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return utc(year, month, day)
}

/** The n-th given weekday (0 = Sunday) of a month. */
function nthWeekday(year: number, month: number, weekday: number, n: number): Date {
  const first = utc(year, month, 1)
  return addDays(first, ((weekday - first.getUTCDay() + 7) % 7) + (n - 1) * 7)
}

/** The dates a shop in Italy plans promotions for, in order of the year. */
export function italianOccasions(year: number): Occasion[] {
  const e = easter(year)
  // Black Friday: the day after the fourth Thursday of November.
  const blackFriday = addDays(nthWeekday(year, 11, 4, 4), 1)
  const list: Occasion[] = [
    { key: 'capodanno', name: 'Capodanno', date: `${year}-01-01` },
    { key: 'epifania', name: 'Epifania', date: `${year}-01-06` },
    { key: 'carnevale', name: 'Carnevale (martedì grasso)', date: ymd(addDays(e, -47)) },
    { key: 'san-valentino', name: 'San Valentino', date: `${year}-02-14` },
    { key: 'festa-donna', name: 'Festa della donna', date: `${year}-03-08` },
    { key: 'festa-papa', name: 'Festa del papà', date: `${year}-03-19` },
    { key: 'pasqua', name: 'Pasqua', date: ymd(e) },
    { key: 'pasquetta', name: 'Pasquetta', date: ymd(addDays(e, 1)) },
    { key: 'festa-mamma', name: 'Festa della mamma', date: ymd(nthWeekday(year, 5, 0, 2)) },
    { key: 'ferragosto', name: 'Ferragosto', date: `${year}-08-15` },
    { key: 'festa-nonni', name: 'Festa dei nonni', date: `${year}-10-02` },
    { key: 'halloween', name: 'Halloween', date: `${year}-10-31` },
    { key: 'black-friday', name: 'Black Friday', date: ymd(blackFriday) },
    { key: 'cyber-monday', name: 'Cyber Monday', date: ymd(addDays(blackFriday, 3)) },
    { key: 'vigilia', name: 'Vigilia di Natale', date: `${year}-12-24` },
    { key: 'natale', name: 'Natale', date: `${year}-12-25` },
    { key: 'san-silvestro', name: 'San Silvestro', date: `${year}-12-31` },
  ]
  return list.sort((x, y) => x.date.localeCompare(y.date))
}

/** A recurring date of the business in a year; a day the month does not have falls on its last day (29/2 → 28/2). */
function ownDate(year: number, month: number, day: number): string {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return ymd(utc(year, month, Math.min(day, last)))
}

/** The occasions from today (included) to `days` days ahead, the soonest first. */
export function upcomingOccasions(own: { name: string; month: number; day: number }[], today: string, days = 21): UpcomingOccasion[] {
  const [y, m, d] = today.split('-').map(Number)
  const start = utc(y, m, d)
  const out: UpcomingOccasion[] = []
  for (const year of [y, y + 1]) {
    for (const o of italianOccasions(year)) out.push({ name: o.name, date: o.date, daysLeft: 0, own: false })
    for (const o of own) out.push({ name: o.name, date: ownDate(year, o.month, o.day), daysLeft: 0, own: true })
  }
  return out
    .map(o => ({ ...o, daysLeft: Math.round((Date.parse(`${o.date}T00:00:00Z`) - start.getTime()) / DAY) }))
    .filter(o => o.daysLeft >= 0 && o.daysLeft <= days)
    .sort((a, b) => a.daysLeft - b.daysLeft || Number(b.own) - Number(a.own))
}
