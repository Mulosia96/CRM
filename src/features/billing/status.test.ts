import { describe, expect, test } from 'vitest'
import { describeStatus, effectiveLimits, writable, type SubscriptionView } from './status'

const now = new Date('2026-12-01T10:00:00Z') // 11:00 in Rome
const base: SubscriptionView = {
  planKey: 'pro',
  planName: 'Pro',
  period: 'month',
  status: 'trialing',
  trialEndsAt: new Date('2026-12-14T23:00:00Z'), // 15 December 00:00 in Rome
  currentPeriodEnd: null,
  cancelAt: null,
  deleteAfter: null,
  freeUntil: null,
  limits: { users: 10, contacts: 25000, emailsMonth: 10000, automations: true, aiCredits: 300 },
}

describe('subscription status', () => {
  test('a running trial counts the days left, today included', () => {
    expect(describeStatus(base, now)).toMatchObject({ writable: true, label: 'Prova gratuita: mancano 14 giorni', warning: null, trialDaysLeft: 14 })
    const last = describeStatus(base, new Date('2026-12-14T20:00:00Z'))
    expect(last).toMatchObject({ label: 'Prova gratuita: ultimo giorno', trialDaysLeft: 1 })
    expect(last.warning).toContain('oggi')
  })

  test('the trial ends at midnight in Rome', () => {
    expect(writable(base, new Date('2026-12-14T22:59:59Z'))).toBe(true)
    expect(writable(base, new Date('2026-12-14T23:00:00Z'))).toBe(false)
    expect(describeStatus(base, new Date('2026-12-15T08:00:00Z'))).toMatchObject({ writable: false, label: 'Prova finita' })
  })

  test('paid, failing, read-only, cancelled and suspended', () => {
    expect(describeStatus({ ...base, status: 'active', period: 'year' }, now)).toMatchObject({ writable: true, label: 'Piano Pro, annuale' })
    expect(describeStatus({ ...base, status: 'past_due' }, now)).toMatchObject({ writable: true, label: 'Piano Pro: pagamento non riuscito' })
    expect(describeStatus({ ...base, status: 'read_only' }, now)).toMatchObject({ writable: false, label: 'Sola lettura' })
    const gone = describeStatus({ ...base, status: 'cancelled', deleteAfter: new Date('2027-01-12T11:00:00Z') }, now)
    expect(gone.writable).toBe(false)
    expect(gone.warning).toContain('12 gennaio 2027')
    expect(describeStatus({ ...base, status: 'suspended', freeUntil: new Date('2099-12-31') }, now).writable).toBe(false)
  })

  test('free months keep the account working whatever the state', () => {
    expect(describeStatus({ ...base, status: 'read_only', freeUntil: new Date('2027-03-01T00:00:00Z') }, now)).toMatchObject({
      writable: true,
      label: 'Piano Pro offerto fino al 1 marzo 2027',
    })
    expect(describeStatus({ ...base, status: 'active', freeUntil: new Date('2099-12-31T00:00:00Z') }, now).label).toBe('Piano Pro offerto')
  })

  test('custom limits go over those of the plan', () => {
    expect(effectiveLimits(base.limits, { contacts: 40000 })).toEqual({ ...base.limits, contacts: 40000 })
    expect(effectiveLimits(base.limits, null)).toEqual(base.limits)
  })
})
