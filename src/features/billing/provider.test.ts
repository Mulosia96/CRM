import { afterEach, describe, expect, it, vi } from 'vitest'
import { FAKE_WEBHOOK_SECRET, webhookSecret } from './provider'

afterEach(() => vi.unstubAllEnvs())

describe('webhook secret', () => {
  it('in development the fake payment signs with the known secret', () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('BILLING_PROVIDER', '')
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', '')
    delete process.env.STRIPE_WEBHOOK_SECRET
    expect(webhookSecret()).toBe(FAKE_WEBHOOK_SECRET)
  })

  it('online with the fake payment the secret in the code is never accepted', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('BILLING_FAKE_ALLOWED', '1')
    delete process.env.STRIPE_WEBHOOK_SECRET
    const secret = webhookSecret()
    expect(secret).not.toBe(FAKE_WEBHOOK_SECRET)
    expect(secret).toMatch(/^whsec_[0-9a-f]{48}$/)
  })

  it('with Stripe and no secret the webhook is not configured', () => {
    vi.stubEnv('BILLING_PROVIDER', 'stripe')
    delete process.env.STRIPE_WEBHOOK_SECRET
    expect(webhookSecret()).toBeNull()
  })
})
