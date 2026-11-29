import { describe, expect, it } from 'vitest'
import { HANDLED_EVENTS } from './events'
import { checkEnv, checkStripe, type StripeReader } from './stripe-check'

const plans = [
  { key: 'base' as const, name: 'Base', monthlyCents: 1900, yearlyCents: 19000 },
  { key: 'pro' as const, name: 'Pro', monthlyCents: 3900, yearlyCents: 39000 },
]
const price = (lookup_key: string, unit_amount: number, interval: string) => ({
  lookup_key,
  unit_amount,
  currency: 'eur',
  recurring: { interval },
  active: true,
})
const on = { available: true, display_preference: { value: 'on' } }

function reader(over: Partial<StripeReader> = {}): StripeReader {
  return {
    prices: async () => [
      price('crm_base_month', 1900, 'month'),
      price('crm_base_year', 19000, 'year'),
      price('crm_pro_month', 3900, 'month'),
      price('crm_pro_year', 39000, 'year'),
    ],
    webhookEndpoints: async () => [{ url: 'https://crm.example.it/api/billing/webhook', status: 'enabled', enabled_events: [...HANDLED_EVENTS] }],
    portalConfigured: async () => true,
    paymentMethods: async () => [{ active: true, is_default: true, card: on, paypal: on, sepa_debit: on }],
    ...over,
  }
}

describe('stripe:check', () => {
  it('everything in place: every line ok', async () => {
    const lines = await checkStripe(reader(), plans, 'https://crm.example.it')
    expect(lines.filter(l => !l.ok)).toEqual([])
    expect(lines).toHaveLength(9)
  })

  it('says which price is missing or wrong, the webhook events and the methods that are off', async () => {
    const lines = await checkStripe(
      reader({
        prices: async () => [price('crm_base_month', 2900, 'month'), price('crm_pro_month', 3900, 'year')],
        webhookEndpoints: async () => [{ url: 'https://crm.example.it/api/billing/webhook', status: 'enabled', enabled_events: ['invoice.paid'] }],
        portalConfigured: async () => false,
        paymentMethods: async () => [{ active: true, is_default: true, card: on, paypal: { available: false, display_preference: { value: 'off' } } }],
      }),
      plans,
      'https://crm.example.it/',
    )
    const bad = lines.filter(l => !l.ok).map(l => l.text)
    expect(bad.some(t => /^Prezzo Base mensile: costa 29,00\s€ ma nel CRM costa 19,00\s€$/.test(t))).toBe(true)
    expect(bad).toContain('Prezzo Base annuale mancante')
    expect(bad.some(t => t.startsWith('Prezzo Pro mensile: si rinnova ogni year'))).toBe(true)
    expect(bad.some(t => t.startsWith('Il webhook non riceve: checkout.session.completed'))).toBe(true)
    expect(bad).toContain('Portale clienti non configurato')
    expect(bad).toContain('PayPal: spento')
    expect(bad).toContain('Addebito SEPA: spento')
  })

  it('checks the variables without showing them', () => {
    const lines = checkEnv({
      STRIPE_SECRET_KEY: 'sk_live_abc123',
      STRIPE_WEBHOOK_SECRET: '',
      BILLING_PROVIDER: 'fake',
      NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
    })
    expect(lines[0]).toMatchObject({ ok: true, warn: true })
    expect(lines.slice(1).every(l => !l.ok)).toBe(true)
    expect(JSON.stringify(lines)).not.toContain('abc123')
  })
})
