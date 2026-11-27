import { describe, expect, test } from 'vitest'
import { nextWindowStart, romeLocalToUtc, utcToRomeLocal } from './rome-time'

describe('Rome local time ↔ UTC', () => {
  test('10:00 in Rome on 29 March 2026, the day of summer time, is 08:00 UTC', () =>
    expect(romeLocalToUtc('2026-03-29T10:00').toISOString()).toBe('2026-03-29T08:00:00.000Z'))
  test('the day before, in winter time, 10:00 is 09:00 UTC', () => expect(romeLocalToUtc('2026-03-28T10:00').toISOString()).toBe('2026-03-28T09:00:00.000Z'))
  test('back to winter time on 25 October 2026', () => expect(romeLocalToUtc('2026-10-25T18:00').toISOString()).toBe('2026-10-25T17:00:00.000Z'))
  test('and back to the input of a form', () => expect(utcToRomeLocal(new Date('2026-03-29T08:00:00Z'))).toBe('2026-03-29T10:00'))
  test('a wrong value is refused', () => expect(() => romeLocalToUtc('domani')).toThrow())
})

describe('nextWindowStart', () => {
  test('inside the window: null; before: today at the opening; after: tomorrow at the opening', () => {
    expect(nextWindowStart(new Date('2026-12-01T10:00:00Z'), 8, 21)).toBeNull()
    expect(nextWindowStart(new Date('2026-12-01T05:00:00Z'), 8, 21)?.toISOString()).toBe('2026-12-01T07:00:00.000Z')
    expect(nextWindowStart(new Date('2026-12-01T21:30:00Z'), 8, 21)?.toISOString()).toBe('2026-12-02T07:00:00.000Z')
    expect(nextWindowStart(new Date('2026-12-01T23:30:00Z'), 0, 24)).toBeNull()
  })

  test('across the changes of time the opening stays at 8:00 in Rome', () => {
    // 22:30 in Rome on 28 March 2026 (winter time) → 8:00 on 29 March (summer time) = 6:00 UTC.
    expect(nextWindowStart(new Date('2026-03-28T21:30:00Z'), 8, 21)?.toISOString()).toBe('2026-03-29T06:00:00.000Z')
    // 22:30 in Rome on 24 October 2026 (summer time) → 8:00 on 25 October (winter time) = 7:00 UTC.
    expect(nextWindowStart(new Date('2026-10-24T20:30:00Z'), 8, 21)?.toISOString()).toBe('2026-10-25T07:00:00.000Z')
  })
})
