const PARTS = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Rome',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function romeParts(d: Date): { y: number; mo: number; d: number; h: number; mi: number } {
  const p = Object.fromEntries(PARTS.formatToParts(d).map(x => [x.type, x.value]))
  return { y: Number(p.year), mo: Number(p.month), d: Number(p.day), h: Number(p.hour), mi: Number(p.minute) }
}

/** "2026-03-29T10:00" read as Rome time (summer and winter time included) → the instant in UTC. */
export function romeLocalToUtc(local: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local.trim())
  if (!m) throw new Error(`Data e ora non valide: ${local}`)
  const wanted = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]))
  // Start from the same clock time in UTC and correct by the Rome offset of that instant (twice for the changeover).
  let guess = wanted
  for (let i = 0; i < 2; i++) {
    const p = romeParts(new Date(guess))
    guess += wanted - Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi)
  }
  return new Date(guess)
}

/** An instant as the value of a datetime-local field in Rome time: "2026-03-29T10:00". */
export function utcToRomeLocal(d: Date): string {
  const p = romeParts(d)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${p.y}-${two(p.mo)}-${two(p.d)}T${two(p.h)}:${two(p.mi)}`
}

/**
 * The window of the promotional emails, in Rome hours [from, to): null when `now` is inside it, otherwise the next
 * moment it opens (summer and winter time included).
 */
export function nextWindowStart(now: Date, from: number, to: number): Date | null {
  if (from <= 0 && to >= 24) return null
  const local = utcToRomeLocal(now)
  const hour = Number(local.slice(11, 13))
  if (hour >= from && hour < to) return null
  const day = local.slice(0, 10)
  const two = (n: number) => String(n).padStart(2, '0')
  if (hour < from) return romeLocalToUtc(`${day}T${two(from)}:00`)
  const [y, m, d] = day.split('-').map(Number)
  const next = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10)
  return romeLocalToUtc(`${next}T${two(from)}:00`)
}

/** "YYYY-MM-DD" of the Rome day of an instant. */
export const romeDay = (d: Date): string => utcToRomeLocal(d).slice(0, 10)

/** "2026-12-31" + 1 → "2027-01-01" (calendar days, no time zone involved). */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}
