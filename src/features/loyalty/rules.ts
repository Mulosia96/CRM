// Loyalty rules as pure functions. They generalize the Scrok "Morsi" card
// (Sito web Sckrok/site/data.js): points per euro, welcome bonus, multiplied weekdays,
// birthday gift once a year. Days and months are always those of Rome.

export type LevelKey = 'nuovo' | 'occasionale' | 'abituale' | 'fedele' | 'vip'

/** A level is reached with at least minOrders orders OR minSpentCents spent in the last 12 months. */
export type LevelRule = { minOrders: number; minSpentCents: number }

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6

export type LoyaltyProgram = {
  pointsPerEuro: number
  rounding: 'down' | 'nearest'
  welcomeBonus: number
  /** 0 = Sunday … 6 = Saturday */
  multipliers: { weekday: Weekday; factor: number }[]
  birthday: { rewardId: string | null; minDaysSinceSet: number }
  levels: Record<Exclude<LevelKey, 'nuovo'>, LevelRule>
}

export const DEFAULT_PROGRAM: LoyaltyProgram = {
  pointsPerEuro: 1,
  rounding: 'down',
  welcomeBonus: 0,
  multipliers: [],
  birthday: { rewardId: null, minDaysSinceSet: 30 },
  levels: {
    occasionale: { minOrders: 2, minSpentCents: 3000 },
    abituale: { minOrders: 4, minSpentCents: 10000 },
    fedele: { minOrders: 12, minSpentCents: 30000 },
    vip: { minOrders: 24, minSpentCents: 60000 },
  },
}

export const LEVEL_LABEL: Record<LevelKey, string> = {
  nuovo: 'Nuovo',
  occasionale: 'Occasionale',
  abituale: 'Abituale',
  fedele: 'Fedele',
  vip: 'VIP',
}

export const LEVEL_ORDER: LevelKey[] = ['nuovo', 'occasionale', 'abituale', 'fedele', 'vip']

export const WEEKDAY_LABEL = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'] as const

const ROME = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Rome', year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short' })
const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }

/** Calendar date and weekday in Rome. */
export function romeParts(d: Date): { year: number; month: number; day: number; weekday: number } {
  const parts = Object.fromEntries(ROME.formatToParts(d).map(p => [p.type, p.value]))
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day), weekday: WEEKDAYS[parts.weekday] }
}

export function pointsForOrder(p: LoyaltyProgram, paidCents: number, orderedAt: Date, firstOrder: boolean): number {
  const raw = (Math.max(paidCents, 0) / 100) * p.pointsPerEuro
  // Small epsilon: 12,99 € × 1 must give 12, not 12.99999… rounded the wrong way.
  const base = p.rounding === 'nearest' ? Math.round(raw + 1e-9) : Math.floor(raw + 1e-9)
  const { weekday } = romeParts(orderedAt)
  const factor = p.multipliers.find(m => m.weekday === weekday)?.factor ?? 1
  return Math.round(base * factor) + (firstOrder ? p.welcomeBonus : 0)
}

/** 29 February is allowed (the gift is in February every year). */
export function validBirthday(day: number, month: number): boolean {
  return Number.isInteger(day) && Number.isInteger(month) && month >= 1 && month <= 12 && day >= 1 && day <= new Date(Date.UTC(2024, month, 0)).getUTCDate()
}

type BirthdayCard = { birthdayDay: number | null; birthdayMonth: number | null; birthdaySetAt: Date | null; birthdayUsedYear: number | null }

export type BirthdayState = { state: 'none' | 'available' | 'used' | 'too-new' | 'wait'; days?: number }

const DAY_MS = 86_400_000
const dayNumber = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) / DAY_MS

/** Gift once a year, in the birthday month (Rome), not before minDaysSinceSet days from when the date was entered. */
export function birthdayStatus(card: BirthdayCard, minDaysSinceSet: number, now: Date): BirthdayState {
  if (!card.birthdayMonth || !card.birthdayDay) return { state: 'none' }
  const today = romeParts(now)
  const daysToMonth = () => {
    const year = card.birthdayMonth! > today.month ? today.year : today.year + 1
    return dayNumber(year, card.birthdayMonth!, 1) - dayNumber(today.year, today.month, today.day)
  }
  if (card.birthdayUsedYear === today.year) return { state: 'used', days: daysToMonth() }
  if (today.month !== card.birthdayMonth) return { state: 'wait', days: daysToMonth() }
  const sinceDays = card.birthdaySetAt ? (now.getTime() - card.birthdaySetAt.getTime()) / DAY_MS : Infinity
  if (sinceDays < minDaysSinceSet) return { state: 'too-new', days: Math.ceil(minDaysSinceSet - sinceDays) }
  return { state: 'available' }
}

/** Highest level reached with the orders and the spending of the last 12 months. */
export function levelFor(p: LoyaltyProgram, orders12m: number, spentCents12m: number): LevelKey {
  let level: LevelKey = 'nuovo'
  for (const key of LEVEL_ORDER.slice(1) as Exclude<LevelKey, 'nuovo'>[]) {
    const rule = p.levels[key]
    if (orders12m >= rule.minOrders || spentCents12m >= rule.minSpentCents) level = key
  }
  return level
}
