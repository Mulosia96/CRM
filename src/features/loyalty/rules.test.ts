import { describe, expect, test } from 'vitest'
import { birthdayStatus, DEFAULT_PROGRAM, levelFor, pointsForOrder, romeParts, validBirthday, type LoyaltyProgram } from './rules'

const scrok: LoyaltyProgram = { ...DEFAULT_PROGRAM, welcomeBonus: 10, multipliers: [{ weekday: 3, factor: 2 }] }
const TUESDAY = new Date('2026-10-13T10:00:00Z')
const WEDNESDAY = new Date('2026-10-14T10:00:00Z')

describe('points (same rules as the Scrok "Morsi" card)', () => {
  test('1 point per euro, rounded down', () => expect(pointsForOrder(scrok, 1299, TUESDAY, false)).toBe(12))
  test('wednesday doubles', () => expect(pointsForOrder(scrok, 1000, WEDNESDAY, false)).toBe(20))
  test('tuesday 23:30 UTC is wednesday in Rome', () => expect(pointsForOrder(scrok, 1000, new Date('2026-10-13T23:30:00Z'), false)).toBe(20))
  test('welcome bonus on the first order', () => expect(pointsForOrder(scrok, 1000, TUESDAY, true)).toBe(20))
  test('welcome bonus is not multiplied', () => expect(pointsForOrder(scrok, 1000, WEDNESDAY, true)).toBe(30))
  test('nearest rounding', () => expect(pointsForOrder({ ...DEFAULT_PROGRAM, rounding: 'nearest' }, 1250, TUESDAY, false)).toBe(13))
  test('half point per euro', () => expect(pointsForOrder({ ...DEFAULT_PROGRAM, pointsPerEuro: 0.5 }, 1000, TUESDAY, false)).toBe(5))
  test('nothing paid, nothing earned (except the welcome)', () => {
    expect(pointsForOrder(scrok, 0, TUESDAY, false)).toBe(0)
    expect(pointsForOrder(scrok, 0, TUESDAY, true)).toBe(10)
  })
})

describe('romeParts', () => {
  test('summer and winter offsets', () => {
    expect(romeParts(new Date('2026-07-01T22:30:00Z'))).toMatchObject({ year: 2026, month: 7, day: 2 })
    expect(romeParts(new Date('2026-12-31T23:30:00Z'))).toMatchObject({ year: 2027, month: 1, day: 1 })
  })
})

describe('birthday gift', () => {
  const now = new Date('2026-10-20T10:00:00Z')
  const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000)
  const card = (over: Partial<Parameters<typeof birthdayStatus>[0]> = {}) => ({
    birthdayDay: 14,
    birthdayMonth: 10,
    birthdaySetAt: daysAgo(60),
    birthdayUsedYear: null,
    ...over,
  })

  test('no birthday → none', () => expect(birthdayStatus(card({ birthdayDay: null, birthdayMonth: null }), 30, now)).toEqual({ state: 'none' }))
  test('birthday available in its month', () => expect(birthdayStatus(card(), 30, now).state).toBe('available'))
  test('birthday used this year', () => expect(birthdayStatus(card({ birthdayUsedYear: 2026 }), 30, now).state).toBe('used'))
  test('birthday available again next year', () =>
    expect(birthdayStatus(card({ birthdayUsedYear: 2025 }), 30, new Date('2026-10-05T10:00:00Z')).state).toBe('available'))
  test('birthday too new', () => expect(birthdayStatus(card({ birthdaySetAt: daysAgo(5) }), 30, now)).toEqual({ state: 'too-new', days: 25 }))
  test('another month → wait, with the days to the 1st of the month', () =>
    expect(birthdayStatus(card({ birthdayMonth: 11 }), 30, new Date('2026-10-30T10:00:00Z'))).toEqual({ state: 'wait', days: 2 }))
  test('29 february in a non-leap year is available in february', () =>
    expect(birthdayStatus(card({ birthdayDay: 29, birthdayMonth: 2, birthdaySetAt: new Date('2026-01-01T00:00:00Z') }), 30, new Date('2027-02-10T10:00:00Z')).state).toBe(
      'available',
    ))
  test('march 1st 00:30 Rome is already march', () =>
    expect(birthdayStatus(card({ birthdayDay: 1, birthdayMonth: 3, birthdaySetAt: new Date('2025-01-01T00:00:00Z') }), 30, new Date('2026-02-28T23:30:00Z')).state).toBe(
      'available',
    ))
  test('validBirthday', () => {
    expect(validBirthday(29, 2)).toBe(true)
    expect(validBirthday(31, 4)).toBe(false)
    expect(validBirthday(0, 1)).toBe(false)
    expect(validBirthday(1, 13)).toBe(false)
  })
})

describe('levels', () => {
  test('levels', () => {
    expect(levelFor(DEFAULT_PROGRAM, 1, 500)).toBe('nuovo')
    expect(levelFor(DEFAULT_PROGRAM, 1, 3000)).toBe('occasionale')
    expect(levelFor(DEFAULT_PROGRAM, 4, 0)).toBe('abituale')
    expect(levelFor(DEFAULT_PROGRAM, 0, 30000)).toBe('fedele')
    expect(levelFor(DEFAULT_PROGRAM, 30, 0)).toBe('vip')
  })
})
