import 'server-only'
import { and, eq, or, type SQL } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import type { Tx } from '@/db/client'
import { automations, billingEvents, plans, subscriptions, type PlanKey, type PlanLimits } from '@/db/schema'
import { recordAudit } from '@/features/audit/record'
import { addDays, romeDay } from '@/lib/rome-time'
import { eventSummary, type BillingChange } from './events'
import { effectiveLimits } from './status'
import { emailOwners } from './notify'

export type ApplyResult = 'applied' | 'duplicate' | 'stale' | 'unknown_account'

/** How long the data stays after the end of a subscription (design §5.15). */
export const KEEP_DAYS_AFTER_END = 30

/** Midnight in Rome at the start of the day `days` after the Rome day of `from`. */
export function romeMidnightAfter(from: Date, days: number): Date {
  const day = addDays(romeDay(from), days)
  // Rome is UTC+1 or UTC+2: try both and keep the one that is midnight in Rome.
  for (const offset of ['+01:00', '+02:00']) {
    const d = new Date(`${day}T00:00:00${offset}`)
    if (romeDay(d) === day && romeDay(new Date(d.getTime() - 1)) !== day) return d
  }
  return new Date(`${day}T00:00:00+01:00`)
}

/**
 * Applies one payment event (plan tappa 8, Task 4): once per event id, never letting an older state overwrite a newer
 * one. Runs as the system: users never write subscriptions.
 */
export async function applyBillingChange(c: BillingChange): Promise<ApplyResult> {
  const notices: { accountId: string; kind: 'failed' | 'cancelled' | 'active' }[] = []
  const result = await adminDb.transaction(async tx => {
    const ids: SQL[] = []
    if (c.accountId) ids.push(eq(subscriptions.accountId, c.accountId))
    if (c.subscriptionId) ids.push(eq(subscriptions.stripeSubscriptionId, c.subscriptionId))
    if (c.customerId) ids.push(eq(subscriptions.stripeCustomerId, c.customerId))
    const [sub] = ids.length
      ? await tx
          .select()
          .from(subscriptions)
          .where(or(...ids))
          .for('update')
          .limit(1)
      : []

    const inserted = await tx
      .insert(billingEvents)
      .values({ id: c.eventId, type: c.type, accountId: sub?.accountId ?? null, occurredAt: c.occurredAt, summary: eventSummary(c) })
      .onConflictDoNothing()
      .returning({ id: billingEvents.id })
    if (inserted.length === 0) return 'duplicate' as const
    if (!sub) return 'unknown_account' as const

    const accountId = sub.accountId
    const set: Partial<typeof subscriptions.$inferInsert> = { updatedAt: new Date() }
    if (c.customerId) set.stripeCustomerId = c.customerId
    if (c.subscriptionId) set.stripeSubscriptionId = c.subscriptionId
    const audit = (action: Parameters<typeof recordAudit>[1]['action'], details?: Record<string, unknown>) =>
      recordAudit(tx, { accountId, actorUserId: null, action, details })

    if (c.state) {
      if (sub.lastEventAt && c.occurredAt < sub.lastEventAt) return 'stale' as const
      const s = c.state
      set.lastEventAt = c.occurredAt
      if (s.plan && s.plan !== sub.planKey) set.planKey = s.plan
      if (s.period) set.period = s.period
      if (s.currentPeriodEnd) set.currentPeriodEnd = s.currentPeriodEnd
      set.cancelAt = s.cancelAt
      if (s.status && s.status !== sub.status && sub.status !== 'suspended') set.status = s.status
      // A suspended account stays so; what Stripe says is kept for when Simone lifts the suspension.
      if (s.status && sub.status === 'suspended') set.suspendedFrom = s.status
      if (s.status === 'cancelled') {
        set.deleteAfter = romeMidnightAfter(s.currentPeriodEnd ?? c.occurredAt, KEEP_DAYS_AFTER_END)
        set.cancelAt = null
      } else if (s.status === 'active') set.deleteAfter = null

      const planChanged = (s.plan && s.plan !== sub.planKey) || (s.period && s.period !== sub.period)
      const becameActive = s.status === 'active' && sub.status !== 'active' && sub.status !== 'past_due'
      if (planChanged || becameActive) {
        await audit('plan_changed', { plan: s.plan ?? sub.planKey, period: s.period ?? sub.period })
        if (becameActive) notices.push({ accountId, kind: 'active' })
      }
      if (s.plan && s.plan !== sub.planKey) await pauseAutomationsOutsidePlan(tx, accountId, s.plan, sub.customLimits)
      if (s.cancelAt && !sub.cancelAt) {
        await audit('subscription_cancelled', { until: s.cancelAt.toISOString() })
        notices.push({ accountId, kind: 'cancelled' })
      }
      if (!s.cancelAt && sub.cancelAt && s.status !== 'cancelled') await audit('subscription_resumed')
      if (s.status === 'cancelled' && sub.status !== 'cancelled') {
        await audit('subscription_cancelled', { ended: true })
        if (!sub.cancelAt) notices.push({ accountId, kind: 'cancelled' })
      }
    }

    if (c.payment === 'pending') set.paymentPending = true
    if (c.payment === 'paid') {
      set.paymentPending = false
      if (sub.status === 'past_due' && !c.state) set.status = 'active'
    }
    if (c.payment === 'failed') {
      set.paymentPending = false
      if (!c.state && (sub.status === 'active' || sub.status === 'trialing' || sub.status === 'read_only')) set.status = 'past_due'
      await audit('payment_failed')
      notices.push({ accountId, kind: 'failed' })
    }
    await tx.update(subscriptions).set(set).where(eq(subscriptions.accountId, accountId))
    return 'applied' as const
  })

  for (const n of notices) await notifyOwners(n.accountId, n.kind)
  return result
}

async function notifyOwners(accountId: string, kind: 'failed' | 'cancelled' | 'active') {
  const [s] = await adminDb
    .select({ planName: plans.name, cancelAt: subscriptions.cancelAt, currentPeriodEnd: subscriptions.currentPeriodEnd })
    .from(subscriptions)
    .innerJoin(plans, eq(plans.key, subscriptions.planKey))
    .where(eq(subscriptions.accountId, accountId))
  if (!s) return
  const until = (s.cancelAt ?? s.currentPeriodEnd)?.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Rome' })
  const button = { label: 'Apri l’abbonamento', path: '/impostazioni/abbonamento' }
  if (kind === 'failed')
    await emailOwners(accountId, {
      subject: 'Pagamento non riuscito',
      title: 'Il pagamento dell’abbonamento non è riuscito',
      text: 'Riproveremo nei prossimi giorni. Per non passare in sola lettura controlla il modo di pagamento: carta, PayPal o conto.',
      button,
    })
  else if (kind === 'cancelled')
    await emailOwners(accountId, {
      subject: 'Abbonamento disdetto',
      title: 'Hai disdetto l’abbonamento',
      text: `Il CRM resta attivo${until ? ` fino al ${until}` : ''}. Dopo, per ${KEEP_DAYS_AFTER_END} giorni puoi ancora vedere e scaricare i tuoi dati; poi si cancellano. Puoi riattivarlo quando vuoi.`,
      button,
    })
  else
    await emailOwners(accountId, {
      subject: `Piano ${s.planName} attivo`,
      title: `Grazie: il piano ${s.planName} è attivo`,
      text: 'Le ricevute dei pagamenti sono nella pagina dell’abbonamento.',
      button,
    })
}

/**
 * On a plan without automations (Base) the automations switched on go in pause: nothing is deleted, and who is
 * inside waits where they are until the account goes back to Pro and someone resumes them (plan tappa 8, Task 6).
 */
export async function pauseAutomationsOutsidePlan(tx: Tx, accountId: string, plan: PlanKey, custom: Partial<PlanLimits> | null) {
  const [p] = await tx.select({ limits: plans.limits }).from(plans).where(eq(plans.key, plan))
  if (!p || effectiveLimits(p.limits, custom).automations) return 0
  const paused = await tx
    .update(automations)
    .set({ status: 'paused', updatedAt: new Date() })
    .where(and(eq(automations.accountId, accountId), eq(automations.status, 'active')))
    .returning({ id: automations.id, name: automations.name })
  for (const a of paused)
    await recordAudit(tx, {
      accountId,
      actorUserId: null,
      action: 'automation_paused',
      entityType: 'automation',
      entityId: a.id,
      details: { name: a.name, reason: 'plan' },
    })
  return paused.length
}
