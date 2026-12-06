import { describe, expect, test } from 'vitest'
import { addMonths, annualCents, contractState, dueAlerts, durationMonths, endAfter, noticeDeadline, renewedDates, totalCents, type ContractDates } from './dates'

const base = (over: Partial<ContractDates> = {}): ContractDates => ({
  status: 'active',
  startsOn: '2027-01-01',
  endsOn: '2027-12-31',
  tacitRenewal: true,
  renewalMonths: null,
  noticeDays: 60,
  alertDays: [60, 30],
  noticeAlertDays: 15,
  valueCents: 5000,
  frequency: 'month',
  ...over,
})

describe('dates and values', () => {
  test('months and ends, also at the end of the month and in leap years', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28')
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29')
    expect(endAfter('2027-01-01', 12)).toBe('2027-12-31')
    expect(endAfter('2027-03-15', 24)).toBe('2029-03-14')
    expect(durationMonths('2027-01-01', '2027-12-31')).toBe(12)
    expect(durationMonths('2027-03-15', '2029-03-14')).toBe(24)
    expect(durationMonths('2027-01-15', '2027-03-10')).toBe(1)
  })

  test('value per year and in all: 50 € a month for 24 months', () => {
    const c = base({ endsOn: '2028-12-31' })
    expect(annualCents(c)).toBe(60000)
    expect(totalCents(c)).toBe(120000)
    expect(totalCents(base({ frequency: 'year', valueCents: 120000, endsOn: '2027-06-30' }))).toBe(60000)
    expect(annualCents(base({ frequency: 'once' }))).toBeNull()
    expect(totalCents(base({ endsOn: null }))).toBeNull()
  })

  test('cancellation deadline and renewal', () => {
    expect(noticeDeadline(base())).toBe('2027-11-01')
    expect(noticeDeadline(base({ tacitRenewal: false }))).toBeNull()
    expect(renewedDates(base())).toEqual({ startsOn: '2028-01-01', endsOn: '2028-12-31' })
    expect(renewedDates(base({ renewalMonths: 6 }))).toEqual({ startsOn: '2028-01-01', endsOn: '2028-06-30' })
  })
})

describe('state and alerts', () => {
  test('the state from the dates', () => {
    expect(contractState(base(), '2027-06-01')).toBe('active')
    expect(contractState(base(), '2027-11-15')).toBe('expiring')
    expect(contractState(base(), '2028-01-01')).toBe('to_renew')
    expect(contractState(base({ tacitRenewal: false }), '2028-01-01')).toBe('expired')
    expect(contractState(base({ status: 'cancelled' }), '2027-11-15')).toBe('cancelled')
  })

  test('only the nearest alert that has come, with a key; the notice alert before the deadline', () => {
    expect(dueAlerts(base(), '2027-10-01')).toEqual([])
    expect(dueAlerts(base(), '2027-11-01')).toEqual([
      { kind: 'alert_end', key: 'end:60:2027-12-31', days: 60, endsOn: '2027-12-31' },
      { kind: 'alert_notice', key: 'notice:2027-11-01', deadline: '2027-11-01' },
    ])
    expect(dueAlerts(base(), '2027-10-20')).toEqual([{ kind: 'alert_notice', key: 'notice:2027-11-01', deadline: '2027-11-01' }])
    expect(dueAlerts(base(), '2027-12-21').map(a => a.key)).toEqual(['end:30:2027-12-31'])
    expect(dueAlerts(base(), '2028-01-01')).toEqual([{ kind: 'alert_renew', key: 'renew:2027-12-31', endsOn: '2027-12-31' }])
    expect(dueAlerts(base({ tacitRenewal: false }), '2028-01-01')).toEqual([{ kind: 'expired', key: 'expired:2027-12-31', endsOn: '2027-12-31' }])
    expect(dueAlerts(base({ status: 'cancelled' }), '2027-12-21')).toEqual([])
    expect(dueAlerts(base({ endsOn: null }), '2027-12-21')).toEqual([])
  })
})
