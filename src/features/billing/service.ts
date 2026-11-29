import 'server-only'
import { asc, eq } from 'drizzle-orm'
import { withUserDb } from '@/db/client'
import { plans, subscriptions, type BillingPeriod, type PlanKey, type PlanLimits } from '@/db/schema'
import { mailBaseUrl } from '@/features/email/tokens'
import { requireOwner } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { getAuthUser } from '@/lib/context'
import type { ServiceCtx } from '@/lib/service-ctx'
import { fakeCheckout, fakePortal, type FakeMethod, type FakePortalAction } from './fake'
import { billingProvider, openPortal, startCheckout, type ProviderName } from './provider'
import { describeStatus, type StatusSummary, type SubscriptionView } from './status'
import { getSubscription } from './subscription'
import { usageOf, type Usage } from './usage'

export type PlanOffer = { key: PlanKey; name: string; monthlyCents: number; yearlyCents: number; limits: PlanLimits }

export type BillingPage = {
  subscription: SubscriptionView
  summary: StatusSummary
  usage: Usage
  plans: PlanOffer[]
  provider: ProviderName
  hasPayment: boolean
  paymentPending: boolean
}

const PLAN_KEYS: PlanKey[] = ['base', 'pro']
const PERIODS: BillingPeriod[] = ['month', 'year']

/** Everything the Abbonamento page shows (only the owner). */
export async function billingPageFor(ctx: ServiceCtx): Promise<ActionResult<BillingPage>> {
  const denied = requireOwner(ctx)
  if (denied) return denied
  const data = await withUserDb(ctx.userId, async tx => {
    const subscription = await getSubscription(tx, ctx.accountId)
    if (!subscription) return null
    const [extra] = await tx
      .select({ customer: subscriptions.stripeCustomerId, pending: subscriptions.paymentPending })
      .from(subscriptions)
      .where(eq(subscriptions.accountId, ctx.accountId))
    const offers = await tx
      .select({ key: plans.key, name: plans.name, monthlyCents: plans.monthlyCents, yearlyCents: plans.yearlyCents, limits: plans.limits })
      .from(plans)
      .where(eq(plans.active, true))
      .orderBy(asc(plans.monthlyCents))
    return { subscription, offers, hasPayment: !!extra?.customer, paymentPending: !!extra?.pending }
  })
  if (!data) return fail('Abbonamento non trovato', 'not_found')
  return ok({
    subscription: data.subscription,
    summary: describeStatus(data.subscription),
    usage: await usageOf(ctx.accountId),
    plans: data.offers,
    provider: billingProvider(),
    hasPayment: data.hasPayment,
    paymentPending: data.paymentPending,
  })
}

/** "Scegli Base" / "Scegli Pro": where to send the owner to pay. */
export async function choosePlanFor(ctx: ServiceCtx, plan: string, period: string, promoCode: string | null): Promise<ActionResult<{ url: string }>> {
  const denied = requireOwner(ctx)
  if (denied) return denied
  if (!PLAN_KEYS.includes(plan as PlanKey) || !PERIODS.includes(period as BillingPeriod)) return fail('Piano non valido', 'invalid')
  const code = promoCode?.trim().toUpperCase() || null
  if (code && !/^[A-Z0-9_-]{2,40}$/.test(code)) return fail('Codice sconto non valido o scaduto', 'invalid')
  const info = await withUserDb(ctx.userId, async tx => {
    const [r] = await tx.select({ customer: subscriptions.stripeCustomerId }).from(subscriptions).where(eq(subscriptions.accountId, ctx.accountId))
    return r
  })
  const email = (await getAuthUser())?.email ?? ''
  const r = await startCheckout({
    accountId: ctx.accountId,
    plan: plan as PlanKey,
    period: period as BillingPeriod,
    promoCode: code,
    email,
    customerId: info?.customer ?? null,
    baseUrl: mailBaseUrl(),
  })
  return r.ok ? ok({ url: r.url }) : fail(r.error, 'invalid')
}

/** "Gestisci pagamento e ricevute": the Stripe customer portal, or the fake one. */
export async function openPortalFor(ctx: ServiceCtx): Promise<ActionResult<{ url: string }>> {
  const denied = requireOwner(ctx)
  if (denied) return denied
  const [r] = await withUserDb(ctx.userId, tx =>
    tx.select({ customer: subscriptions.stripeCustomerId }).from(subscriptions).where(eq(subscriptions.accountId, ctx.accountId)),
  )
  const p = await openPortal({ customerId: r?.customer ?? null, baseUrl: mailBaseUrl() })
  return p.ok ? ok({ url: p.url }) : fail(p.error, 'invalid')
}

/** "Paga (prova)" on the fake payment page. */
export async function fakePayFor(ctx: ServiceCtx, plan: string, period: string, method: string): Promise<ActionResult<null>> {
  const denied = requireOwner(ctx)
  if (denied) return denied
  if (billingProvider() !== 'fake') return fail('Il pagamento di prova è spento', 'forbidden')
  if (!PLAN_KEYS.includes(plan as PlanKey) || !PERIODS.includes(period as BillingPeriod) || !['card', 'paypal', 'sepa'].includes(method))
    return fail('Dati del pagamento non validi', 'invalid')
  await fakeCheckout(ctx.accountId, plan as PlanKey, period as BillingPeriod, method as FakeMethod)
  return ok(null)
}

const PORTAL_KINDS: FakePortalAction['kind'][] = ['change', 'cancel', 'resume', 'renewal_ok', 'renewal_failed', 'give_up', 'end', 'sepa_confirmed']

/** A button of the fake customer portal. */
export async function fakePortalFor(ctx: ServiceCtx, action: FakePortalAction): Promise<ActionResult<null>> {
  const denied = requireOwner(ctx)
  if (denied) return denied
  if (billingProvider() !== 'fake') return fail('Il pagamento di prova è spento', 'forbidden')
  if (!PORTAL_KINDS.includes(action.kind)) return fail('Azione non valida', 'invalid')
  if (action.kind === 'change' && (!PLAN_KEYS.includes(action.plan) || !PERIODS.includes(action.period))) return fail('Piano non valido', 'invalid')
  await fakePortal(ctx.accountId, action)
  return ok(null)
}

/** For the "Pagamento in corso…" page: the state in words, read again every few seconds. */
export async function paymentStateFor(ctx: ServiceCtx): Promise<ActionResult<{ paid: boolean; label: string }>> {
  const denied = requireOwner(ctx)
  if (denied) return denied
  const sub = await withUserDb(ctx.userId, tx => getSubscription(tx, ctx.accountId))
  if (!sub) return fail('Abbonamento non trovato', 'not_found')
  const paid = (sub.status === 'active' || sub.status === 'past_due') && !(sub.freeUntil && sub.freeUntil.getUTCFullYear() >= 2090)
  return ok({ paid, label: paid ? `Grazie, il piano ${sub.planName} è attivo` : 'Pagamento in corso…' })
}
