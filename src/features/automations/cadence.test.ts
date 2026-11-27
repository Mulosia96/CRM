import { describe, expect, test } from 'vitest'
import { describeSchedule, nextIssueAt, scheduleSchema } from './cadence'

const s = (v: unknown) => scheduleSchema.parse(v)

describe('nextIssueAt', () => {
  test('"first Monday of the month at 10" after 2 March 2026 at 10 → 6 April 2026, 08:00 UTC (summer time)', () => {
    const first = s({ every: 'month', nth: 1, weekday: 1, time: '10:00' })
    expect(nextIssueAt(first, new Date('2026-03-01T12:00:00Z')).toISOString()).toBe('2026-03-02T09:00:00.000Z')
    expect(nextIssueAt(first, new Date('2026-03-02T09:00:00Z')).toISOString()).toBe('2026-04-06T08:00:00.000Z')
  })

  test('"last Friday" of February 2027', () => {
    expect(nextIssueAt(s({ every: 'month', nth: 'last', weekday: 5, time: '10:00' }), new Date('2027-02-01T00:00:00Z')).toISOString()).toBe(
      '2027-02-26T09:00:00.000Z',
    )
  })

  test('"day 28" of every month, also February', () => {
    const day = s({ every: 'month', day: 28, time: '09:30' })
    expect(nextIssueAt(day, new Date('2027-01-28T09:00:00Z')).toISOString()).toBe('2027-02-28T08:30:00.000Z')
    expect(nextIssueAt(day, new Date('2027-02-28T08:30:00Z')).toISOString()).toBe('2027-03-28T07:30:00.000Z')
  })

  test('every Tuesday', () => {
    expect(nextIssueAt(s({ every: 'week', weekday: 2, time: '10:00' }), new Date('2026-12-01T09:00:00Z')).toISOString()).toBe('2026-12-08T09:00:00.000Z')
  })

  test('in words, and checked', () => {
    expect(describeSchedule(s({ every: 'week', weekday: 2, time: '10:00' }))).toBe('Ogni martedì alle 10:00')
    expect(describeSchedule(s({ every: 'month', nth: 'last', weekday: 5, time: '10:00' }))).toBe('L’ultimo venerdì del mese alle 10:00')
    expect(describeSchedule(s({ every: 'month', nth: 1, weekday: 1, time: '10:00' }))).toBe('Il primo lunedì del mese alle 10:00')
    expect(scheduleSchema.safeParse({ every: 'month', day: 31, time: '10:00' }).success).toBe(false)
    expect(s({ every: 'week', weekday: 2, time: '10:00' }).prepareDaysBefore).toBe(3)
  })
})
