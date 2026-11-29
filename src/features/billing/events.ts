import type { AccountPlanStatus, BillingPeriod, PlanKey } from '@/db/schema'

/**
 * A Stripe event reduced to what the CRM needs (plan tappa 8, Task 4). The same shape comes from the real Stripe
 * and from the fake payment used in development, so both go through the same code.
 */
export type BillingChange = {
  eventId: string
  type: string
  occurredAt: Date
  accountId: string | null
  customerId: string | null
  subscriptionId: string | null
  /** Set for events that say how the subscription is now. */
  state?: {
    plan: PlanKey | null
    period: BillingPeriod | null
    status: AccountPlanStatus | null
    currentPeriodEnd: Date | null
    cancelAt: Date | null
  }
  payment?: 'paid' | 'failed' | 'pending'
}

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {})
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
const idOf = (v: unknown): string | null => str(v) ?? str(obj(v).id)
const date = (v: unknown): Date | null => (typeof v === 'number' ? new Date(v * 1000) : null)

/** Prices are found by their lookup key on Stripe: crm_base_month, crm_pro_year… (docs/stripe.md). */
export function priceKey(lookupKey: string | null): { plan: PlanKey; period: BillingPeriod } | null {
  const m = /^crm_(base|pro)_(month|year)$/.exec(lookupKey ?? '')
  return m ? { plan: m[1] as PlanKey, period: m[2] as BillingPeriod } : null
}
export const lookupKeyOf = (plan: PlanKey, period: BillingPeriod) => `crm_${plan}_${period}`

/** Stripe's subscription status → the CRM's. null: no change (the first payment is still being made). */
export function statusFromStripe(s: string | null): AccountPlanStatus | null {
  switch (s) {
    case 'active':
    case 'trialing':
      return 'active'
    case 'past_due':
      return 'past_due'
    case 'unpaid':
    case 'paused':
      return 'read_only'
    case 'canceled':
      return 'cancelled'
    default:
      return null // incomplete, incomplete_expired
  }
}

function subscriptionState(sub: Obj): BillingChange['state'] {
  const item = obj((obj(sub.items).data as unknown[] | undefined)?.[0])
  const price = obj(item.price)
  const key = priceKey(str(price.lookup_key)) ?? priceKey(str(obj(sub.metadata).price_key))
  return {
    plan: key?.plan ?? null,
    period: key?.period ?? null,
    status: statusFromStripe(str(sub.status)),
    // Newer Stripe API versions keep the period on the item.
    currentPeriodEnd: date(sub.current_period_end) ?? date(item.current_period_end),
    cancelAt: sub.cancel_at_period_end ? (date(sub.current_period_end) ?? date(item.current_period_end)) : date(sub.cancel_at),
  }
}

export const HANDLED_EVENTS = [
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'invoice.paid',
  'invoice.payment_failed',
] as const

/** null for the events the CRM does not use. */
export function toBillingChange(event: { id: string; type: string; created: number; data: { object: unknown } }): BillingChange | null {
  if (!(HANDLED_EVENTS as readonly string[]).includes(event.type)) return null
  const o = obj(event.data.object)
  const base = { eventId: event.id, type: event.type, occurredAt: new Date(event.created * 1000) }
  if (event.type.startsWith('checkout.session.')) {
    const paid = str(o.payment_status)
    return {
      ...base,
      accountId: str(o.client_reference_id) ?? str(obj(o.metadata).account_id),
      customerId: idOf(o.customer),
      subscriptionId: idOf(o.subscription),
      payment:
        event.type === 'checkout.session.async_payment_failed'
          ? 'failed'
          : event.type === 'checkout.session.async_payment_succeeded' || paid === 'paid' || paid === 'no_payment_required'
            ? 'paid'
            : 'pending',
    }
  }
  if (event.type.startsWith('customer.subscription.')) {
    const state = subscriptionState(o)!
    if (event.type === 'customer.subscription.deleted') state.status = 'cancelled'
    return { ...base, accountId: str(obj(o.metadata).account_id), customerId: idOf(o.customer), subscriptionId: str(o.id), state }
  }
  // invoice.*
  const subId = idOf(o.subscription) ?? idOf(obj(obj(o.parent).subscription_details).subscription)
  return {
    ...base,
    accountId: str(obj(obj(o.subscription_details).metadata).account_id) ?? str(obj(obj(obj(o.parent).subscription_details).metadata).account_id),
    customerId: idOf(o.customer),
    subscriptionId: subId,
    payment: event.type === 'invoice.paid' ? 'paid' : 'failed',
  }
}

/** What is kept of an event in billing_events: never card, PayPal or bank data, nor names and emails. */
export function eventSummary(c: BillingChange): Record<string, unknown> {
  return {
    subscription: c.subscriptionId,
    ...(c.state && { plan: c.state.plan, period: c.state.period, status: c.state.status }),
    ...(c.payment && { payment: c.payment }),
  }
}
