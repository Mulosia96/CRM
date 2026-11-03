import { describe, expect, test } from 'vitest'
import { romeLocalToUtc, utcToRomeLocal } from './rome-time'

describe('Rome local time ↔ UTC', () => {
  test('10:00 in Rome on 29 March 2026, the day of summer time, is 08:00 UTC', () =>
    expect(romeLocalToUtc('2026-03-29T10:00').toISOString()).toBe('2026-03-29T08:00:00.000Z'))
  test('the day before, in winter time, 10:00 is 09:00 UTC', () => expect(romeLocalToUtc('2026-03-28T10:00').toISOString()).toBe('2026-03-28T09:00:00.000Z'))
  test('back to winter time on 25 October 2026', () => expect(romeLocalToUtc('2026-10-25T18:00').toISOString()).toBe('2026-10-25T17:00:00.000Z'))
  test('and back to the input of a form', () => expect(utcToRomeLocal(new Date('2026-03-29T08:00:00Z'))).toBe('2026-03-29T10:00'))
  test('a wrong value is refused', () => expect(() => romeLocalToUtc('domani')).toThrow())
})
