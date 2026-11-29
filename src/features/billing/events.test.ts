import { describe, expect, test } from 'vitest'
import { eventSummary, priceKey, statusFromStripe, toBillingChange } from './events'

describe('Stripe events', () => {
  test('prices are found by lookup key', () => {
    expect(priceKey('crm_pro_year')).toEqual({ plan: 'pro', period: 'year' })
    expect(priceKey('other')).toBeNull()
  })

  test('Stripe states become CRM states; an incomplete first payment changes nothing', () => {
    expect(['active', 'trialing', 'past_due', 'unpaid', 'paused', 'canceled', 'incomplete'].map(statusFromStripe)).toEqual([
      'active',
      'active',
      'past_due',
      'read_only',
      'read_only',
      'cancelled',
      null,
    ])
  })

  test('newer API versions: the period end on the item, the subscription of an invoice under parent', () => {
    const sub = toBillingChange({
      id: 'e1',
      type: 'customer.subscription.updated',
      created: 1_800_000_000,
      data: {
        object: {
          id: 'sub_1',
          customer: 'cus_1',
          status: 'active',
          cancel_at_period_end: true,
          items: { data: [{ current_period_end: 1_802_000_000, price: { lookup_key: 'crm_base_month' } }] },
        },
      },
    })
    expect(sub?.state).toMatchObject({ plan: 'base', period: 'month', currentPeriodEnd: new Date(1_802_000_000_000), cancelAt: new Date(1_802_000_000_000) })
    const inv = toBillingChange({
      id: 'e2',
      type: 'invoice.payment_failed',
      created: 1_800_000_000,
      data: { object: { customer: 'cus_1', parent: { subscription_details: { subscription: 'sub_1', metadata: { account_id: 'acc' } } } } },
    })
    expect(inv).toMatchObject({ subscriptionId: 'sub_1', accountId: 'acc', payment: 'failed' })
  })

  test('the summary keeps no personal or payment data', () => {
    const c = toBillingChange({
      id: 'e3',
      type: 'checkout.session.completed',
      created: 1,
      data: {
        object: {
          client_reference_id: 'acc',
          customer: 'cus_1',
          subscription: 'sub_1',
          payment_status: 'unpaid',
          customer_details: { email: 'a@b.it', name: 'Anna' },
        },
      },
    })!
    expect(c.payment).toBe('pending')
    expect(JSON.stringify(eventSummary(c))).not.toMatch(/a@b|Anna|cus_1/)
  })
})
