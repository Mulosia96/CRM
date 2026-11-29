import 'server-only'
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { subscriptions, type BillingPeriod, type PlanKey } from '@/db/schema'
import { lookupKeyOf } from './events'
import { billingProvider, stripe, webhookSecret } from './provider'
import { handleWebhook } from './webhook'

// The fake payment (plan tappa 8, Task 3): it builds the same events Stripe would send, signs them with the
// development secret and passes them to the webhook handler. Never available when the real Stripe is on.

export type FakeMethod = 'card' | 'paypal' | 'sepa'
export type FakePortalAction =
  | { kind: 'change'; plan: PlanKey; period: BillingPeriod }
  | { kind: 'cancel' }
  | { kind: 'resume' }
  | { kind: 'renewal_ok' }
  | { kind: 'renewal_failed' }
  | { kind: 'give_up' }
  | { kind: 'end' }
  | { kind: 'sepa_confirmed' }

let clock = 0
/** Seconds, always increasing: two events built in the same second keep their order. */
function created(): number {
  clock = Math.max(clock + 1, Math.floor(Date.now() / 1000))
  return clock
}

async function send(type: string, object: Record<string, unknown>) {
  const body = JSON.stringify({ id: `evt_fake_${randomUUID()}`, object: 'event', type, created: created(), data: { object } })
  const signature = stripe().webhooks.generateTestHeaderString({ payload: body, secret: webhookSecret()! })
  return handleWebhook(body, signature)
}

const ids = (accountId: string) => ({ customer: `cus_fake_${accountId.slice(0, 8)}`, subscription: `sub_fake_${accountId.slice(0, 8)}` })

function periodEnd(period: BillingPeriod, from = new Date()): number {
  const d = new Date(from)
  if (period === 'year') d.setFullYear(d.getFullYear() + 1)
  else d.setMonth(d.getMonth() + 1)
  return Math.floor(d.getTime() / 1000)
}

function subscriptionObject(
  accountId: string,
  s: { plan: PlanKey; period: BillingPeriod; status: string; end: number; cancelAtPeriodEnd?: boolean },
): Record<string, unknown> {
  const { customer, subscription } = ids(accountId)
  return {
    id: subscription,
    object: 'subscription',
    customer,
    status: s.status,
    metadata: { account_id: accountId },
    cancel_at_period_end: !!s.cancelAtPeriodEnd,
    cancel_at: null,
    current_period_end: s.end,
    items: { data: [{ price: { lookup_key: lookupKeyOf(s.plan, s.period) } }] },
  }
}

function assertFake() {
  if (billingProvider() !== 'fake') throw new Error('The fake payment is off')
}

/** "Paga (prova)": the first payment with card, PayPal or SEPA (SEPA stays to be confirmed). */
export async function fakeCheckout(accountId: string, plan: PlanKey, period: BillingPeriod, method: FakeMethod) {
  assertFake()
  const { customer, subscription } = ids(accountId)
  const end = periodEnd(period)
  await send('checkout.session.completed', {
    object: 'checkout.session',
    client_reference_id: accountId,
    customer,
    subscription,
    payment_status: method === 'sepa' ? 'unpaid' : 'paid',
    metadata: { account_id: accountId },
  })
  await send('customer.subscription.created', subscriptionObject(accountId, { plan, period, status: 'active', end }))
  if (method !== 'sepa')
    await send('invoice.paid', { object: 'invoice', customer, subscription, subscription_details: { metadata: { account_id: accountId } } })
}

/** The fake customer portal: what the owner could do on Stripe's page, and what Stripe could do by itself later. */
export async function fakePortal(accountId: string, action: FakePortalAction) {
  assertFake()
  const [sub] = await adminDb.select().from(subscriptions).where(eq(subscriptions.accountId, accountId))
  if (!sub) throw new Error('No subscription')
  const { customer, subscription } = ids(accountId)
  const end = sub.currentPeriodEnd ? Math.floor(sub.currentPeriodEnd.getTime() / 1000) : periodEnd(sub.period)
  const now = { plan: sub.planKey, period: sub.period, end, cancelAtPeriodEnd: !!sub.cancelAt }
  const invoice = { object: 'invoice', customer, subscription, subscription_details: { metadata: { account_id: accountId } } }
  const update = (o: Partial<Parameters<typeof subscriptionObject>[1]>) =>
    send('customer.subscription.updated', subscriptionObject(accountId, { ...now, status: 'active', ...o }))
  switch (action.kind) {
    case 'change':
      return update({ plan: action.plan, period: action.period, end: action.period === sub.period ? end : periodEnd(action.period) })
    case 'cancel':
      return update({ cancelAtPeriodEnd: true })
    case 'resume':
      return update({ cancelAtPeriodEnd: false })
    case 'renewal_ok':
      await send('invoice.paid', invoice)
      return update({ end: periodEnd(sub.period, new Date(end * 1000)) })
    case 'renewal_failed':
      await send('invoice.payment_failed', invoice)
      return update({ status: 'past_due' })
    case 'give_up':
      return update({ status: 'unpaid' })
    case 'end':
      return send('customer.subscription.deleted', subscriptionObject(accountId, { ...now, status: 'canceled', end: Math.floor(Date.now() / 1000) }))
    case 'sepa_confirmed':
      await send('checkout.session.async_payment_succeeded', {
        object: 'checkout.session',
        client_reference_id: accountId,
        customer,
        subscription,
        payment_status: 'paid',
      })
      return send('invoice.paid', invoice)
  }
}
