// Step 4 "Quando" (plan tappa 11, Task 2): pure helpers on Rome times ("2026-12-01T22:30"), for the page and the step.

/** A time outside the window of the promotional emails. */
export const outsideWindow = (local: string, w: { from: number; to: number }) => {
  const hour = Number(local.slice(11, 13))
  return hour < w.from || hour >= w.to
}

/** "martedì 8 dicembre alle 10:00". */
export function spokenLocal(local: string): string {
  const [day, time] = local.split('T')
  const date = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`))
  return `${date} alle ${time}`
}
