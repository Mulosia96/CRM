import { describe, expect, test } from 'vitest'
import { orderPeriod, romeMidnight } from './periods'

describe('romeMidnight', () => {
  test('winter: Rome is UTC+1', () => expect(romeMidnight(2026, 1, 1).toISOString()).toBe('2025-12-31T23:00:00.000Z'))
  test('summer: Rome is UTC+2', () => expect(romeMidnight(2026, 7, 1).toISOString()).toBe('2026-06-30T22:00:00.000Z'))
  test('month 13 rolls into next year', () => expect(romeMidnight(2026, 13, 1).toISOString()).toBe('2026-12-31T23:00:00.000Z'))
})

describe('orderPeriod', () => {
  // 1 November 2026, 00:30 in Rome (CET, UTC+1) = 31 October 23:30 UTC
  const now = new Date('2026-10-31T23:30:00Z')

  test('this month starts at Rome midnight of the 1st, even when UTC is still in the previous month', () =>
    expect(orderPeriod('mese', now)).toEqual({ from: new Date('2026-10-31T23:00:00Z'), to: undefined }))

  test('last month: whole October in Rome time (DST ended on the 25th)', () =>
    expect(orderPeriod('mese-scorso', now)).toEqual({ from: new Date('2026-09-30T22:00:00Z'), to: new Date('2026-10-31T23:00:00Z') }))

  test('last month in January is December of the previous year', () =>
    expect(orderPeriod('mese-scorso', new Date('2027-01-15T12:00:00Z'))).toEqual({
      from: new Date('2026-11-30T23:00:00Z'),
      to: new Date('2026-12-31T23:00:00Z'),
    }))

  test('last 12 months: 12 calendar months including this one (December 2025 → November 2026)', () =>
    expect(orderPeriod('12-mesi', now)).toEqual({ from: new Date('2025-11-30T23:00:00Z'), to: undefined }))
})
