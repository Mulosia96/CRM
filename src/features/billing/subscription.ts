import 'server-only'
import { eq } from 'drizzle-orm'
import type { Tx } from '@/db/client'
import { plans, subscriptions } from '@/db/schema'
import { effectiveLimits, type SubscriptionView } from './status'

/** The subscription of the account with its plan; only the owner reads it (RLS), the others get null. */
export async function getSubscription(tx: Tx, accountId: string): Promise<SubscriptionView | null> {
  const [r] = await tx
    .select({
      planKey: subscriptions.planKey,
      planName: plans.name,
      period: subscriptions.period,
      status: subscriptions.status,
      trialEndsAt: subscriptions.trialEndsAt,
      currentPeriodEnd: subscriptions.currentPeriodEnd,
      cancelAt: subscriptions.cancelAt,
      deleteAfter: subscriptions.deleteAfter,
      freeUntil: subscriptions.freeUntil,
      planLimits: plans.limits,
      customLimits: subscriptions.customLimits,
    })
    .from(subscriptions)
    .innerJoin(plans, eq(plans.key, subscriptions.planKey))
    .where(eq(subscriptions.accountId, accountId))
  if (!r) return null
  const { planLimits, customLimits, ...rest } = r
  return { ...rest, limits: effectiveLimits(planLimits, customLimits) }
}
