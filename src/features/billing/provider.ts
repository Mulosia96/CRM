import 'server-only'
import { randomBytes } from 'node:crypto'
import Stripe from 'stripe'
import type { BillingPeriod, PlanKey } from '@/db/schema'
import { lookupKeyOf } from './events'

// Payments (plan tappa 8, Task 3): Stripe Checkout and the Stripe customer portal, or a fake payment that behaves
// the same way for development and tests. Card, PayPal and SEPA direct debit are switched on in the Stripe
// dashboard: Checkout shows the ones that are on, with no code per method.

export type ProviderName = 'stripe' | 'fake'

/** The fake payment is never available in production unless asked for on purpose (online trial, phase A). */
export function billingProvider(): ProviderName {
  if (process.env.BILLING_PROVIDER === 'stripe') return 'stripe'
  if (process.env.NODE_ENV === 'production' && process.env.BILLING_FAKE_ALLOWED !== '1') return 'stripe'
  return 'fake'
}

/** Secret of the fake webhooks, only for development: real ones use STRIPE_WEBHOOK_SECRET. */
export const FAKE_WEBHOOK_SECRET = 'whsec_crm_fake_local_only'

// Online with the fake payment (phase A) the fake webhooks are signed with a secret of this process only: the one
// above is in the code, and anyone who reads it could otherwise give themselves a plan through the public endpoint.
const PROCESS_SECRET = `whsec_${randomBytes(24).toString('hex')}`

export function webhookSecret(): string | null {
  if (billingProvider() === 'fake') return process.env.STRIPE_WEBHOOK_SECRET ?? (process.env.NODE_ENV === 'production' ? PROCESS_SECRET : FAKE_WEBHOOK_SECRET)
  return process.env.STRIPE_WEBHOOK_SECRET ?? null
}

let client: Stripe | null = null
/** The Stripe client. Verifying a webhook works without a key (it only checks the signature). */
export function stripe(): Stripe {
  client ??= new Stripe(process.env.STRIPE_SECRET_KEY ?? 'sk_test_offline_verification_only', { maxNetworkRetries: 2 })
  return client
}

export type CheckoutInput = {
  accountId: string
  plan: PlanKey
  period: BillingPeriod
  promoCode: string | null
  email: string
  customerId: string | null
  baseUrl: string
}

/** Where to send the owner to pay: Stripe Checkout, or the fake payment page. */
export async function startCheckout(i: CheckoutInput): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (billingProvider() === 'fake') {
    const q = new URLSearchParams({ piano: i.plan, periodo: i.period, ...(i.promoCode && { codice: i.promoCode }) })
    return { ok: true, url: `/impostazioni/abbonamento/prova-pagamento?${q}` }
  }
  if (!process.env.STRIPE_SECRET_KEY) return { ok: false, error: 'Il pagamento online non è ancora collegato: scrivi all’assistenza' }
  const s = stripe()
  const prices = await s.prices.list({ lookup_keys: [lookupKeyOf(i.plan, i.period)], active: true, limit: 1 })
  const price = prices.data[0]
  if (!price) return { ok: false, error: 'Questo piano non si può ancora comprare online: scrivi all’assistenza' }
  let promotion: string | undefined
  if (i.promoCode) {
    const codes = await s.promotionCodes.list({ code: i.promoCode, active: true, limit: 1 })
    if (!codes.data[0]) return { ok: false, error: 'Codice sconto non valido o scaduto' }
    promotion = codes.data[0].id
  }
  const session = await s.checkout.sessions.create({
    mode: 'subscription',
    locale: 'it',
    client_reference_id: i.accountId,
    metadata: { account_id: i.accountId },
    subscription_data: { metadata: { account_id: i.accountId } },
    ...(i.customerId ? { customer: i.customerId } : { customer_email: i.email }),
    line_items: [{ price: price.id, quantity: 1 }],
    ...(promotion ? { discounts: [{ promotion_code: promotion }] } : { allow_promotion_codes: true }),
    success_url: `${i.baseUrl}/impostazioni/abbonamento?esito=pagato`,
    cancel_url: `${i.baseUrl}/impostazioni/abbonamento?esito=annullato`,
  })
  return session.url ? { ok: true, url: session.url } : { ok: false, error: 'Non è stato possibile aprire il pagamento: riprova tra poco' }
}

/** Card, PayPal or bank account, plan changes, cancellation and receipts: the Stripe portal, or the fake one. */
export async function openPortal(i: { customerId: string | null; baseUrl: string }): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (billingProvider() === 'fake') return { ok: true, url: '/impostazioni/abbonamento/prova-portale' }
  if (!process.env.STRIPE_SECRET_KEY) return { ok: false, error: 'Il pagamento online non è ancora collegato: scrivi all’assistenza' }
  if (!i.customerId) return { ok: false, error: 'Non c’è ancora un pagamento da gestire: scegli prima un piano' }
  const portal = await stripe().billingPortal.sessions.create({ customer: i.customerId, locale: 'it', return_url: `${i.baseUrl}/impostazioni/abbonamento` })
  return { ok: true, url: portal.url }
}
