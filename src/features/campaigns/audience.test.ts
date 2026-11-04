import { describe, expect, test } from 'vitest'
import { combineAudience, type Candidate } from './audience'

const c = (contactId: string, email: string | null, via: 'list' | 'segment', reason?: Candidate['reason']): Candidate => ({ contactId, email, via, reason })

describe('combineAudience', () => {
  test('a person in a list and in a segment receives the campaign once', () => {
    const r = combineAudience([c('anna', 'anna@example.com', 'list'), c('anna', 'anna@example.com', 'segment')], new Set())
    expect(r.recipients).toEqual([{ contactId: 'anna', email: 'anna@example.com', via: 'list' }])
  })

  test('one admitting path is enough: unsubscribed from the list but in a segment with consent', () => {
    const r = combineAudience([c('anna', 'anna@example.com', 'list', 'unsubscribed'), c('anna', 'anna@example.com', 'segment')], new Set())
    expect(r.recipients).toEqual([{ contactId: 'anna', email: 'anna@example.com', via: 'segment' }])
    expect(r.excluded.unsubscribed).toBe(0)
  })

  test('an exclusion wins over an inclusion', () => {
    const r = combineAudience([c('anna', 'anna@example.com', 'list')], new Set(['anna']))
    expect(r.recipients).toEqual([])
    expect(r.excluded.excludedByRule).toBe(1)
  })

  test('the same address written differently goes once', () => {
    const r = combineAudience([c('anna', 'Anna@Example.com', 'list'), c('anna2', 'anna@example.com ', 'segment')], new Set())
    expect(r.recipients).toHaveLength(1)
    expect(r.excluded.sameEmail).toBe(1)
  })

  test('a person nobody admits is counted once, with the most telling reason', () => {
    const r = combineAudience(
      [
        c('bruno', 'bruno@example.com', 'list', 'unsubscribed'),
        c('bruno', 'bruno@example.com', 'segment', 'noConsent'),
        c('carla', null, 'segment', 'noEmail'),
      ],
      new Set(),
    )
    expect(r.excluded).toMatchObject({ noConsent: 1, unsubscribed: 0, noEmail: 1 })
  })
})
