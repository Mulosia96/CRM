import { romeParts } from '@/features/loyalty/rules'

export const ORDER_PERIODS = { mese: 'Questo mese', 'mese-scorso': 'Mese scorso', '12-mesi': 'Ultimi 12 mesi' } as const
export type OrderPeriod = keyof typeof ORDER_PERIODS

/** The instant it is midnight in Rome on that day (month may overflow: 13 = January next year). */
export function romeMidnight(year: number, month: number, day: number): Date {
  const guess = new Date(Date.UTC(year, month - 1, day))
  // Rome's wall clock at that UTC instant tells the offset (1 or 2 hours).
  const p = romeParts(guess)
  const wall = Date.UTC(p.year, p.month - 1, p.day, Number(ROME_HOUR.format(guess)) % 24)
  return new Date(guess.getTime() - (wall - guess.getTime()))
}

const ROME_HOUR = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', hour: '2-digit', hourCycle: 'h23' })

/** Period filters of the orders list, with month boundaries in Rome time. */
export function orderPeriod(period: OrderPeriod, now = new Date()): { from: Date; to: Date | undefined } {
  const { year, month } = romeParts(now)
  switch (period) {
    case 'mese':
      return { from: romeMidnight(year, month, 1), to: undefined }
    case 'mese-scorso':
      return { from: romeMidnight(year, month - 1, 1), to: romeMidnight(year, month, 1) }
    case '12-mesi':
      return { from: romeMidnight(year, month - 11, 1), to: undefined }
  }
}
