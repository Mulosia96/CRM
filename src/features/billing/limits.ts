import 'server-only'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { plans, subscriptions, type PlanKey } from '@/db/schema'
import { fail, type ActionResult } from '@/lib/action-result'
import { effectiveLimits } from './status'
import { usageOf } from './usage'

// The plan limits (plan tappa 8, Task 6): users, contacts (people and companies not in the bin) and campaign and
// automation emails of the Rome month. Counted as the system, so every role meets the same limit.

export type LimitKind = 'users' | 'contacts' | 'emailsMonth'

export type Room = { kind: LimitKind; limit: number | null; used: number; left: number | null; planKey: PlanKey; planName: string; automations: boolean }

export async function planOf(accountId: string) {
  const [r] = await adminDb
    .select({ planKey: subscriptions.planKey, planName: plans.name, limits: plans.limits, custom: subscriptions.customLimits })
    .from(subscriptions)
    .innerJoin(plans, eq(plans.key, subscriptions.planKey))
    .where(eq(subscriptions.accountId, accountId))
  if (!r) return null
  return { planKey: r.planKey, planName: r.planName, limits: effectiveLimits(r.limits, r.custom) }
}

/** How much room is left of one limit (left null = no limit). */
export async function roomFor(accountId: string, kind: LimitKind): Promise<Room> {
  const p = await planOf(accountId)
  const usage = await usageOf(accountId)
  const limit = p ? p.limits[kind] : null
  const used = usage[kind]
  return {
    kind,
    limit,
    used,
    left: limit === null ? null : Math.max(0, limit - used),
    planKey: p?.planKey ?? 'pro',
    planName: p?.planName ?? 'Pro',
    automations: p?.limits.automations ?? true,
  }
}

const n = (v: number) => v.toLocaleString('it-IT')

export function limitMessage(r: Room, adding = 1): string {
  const upgrade = r.planKey === 'base' ? 'passa al piano Pro' : 'scrivi all’assistenza'
  switch (r.kind) {
    case 'users':
      return `Il piano ${r.planName} comprende fino a ${n(r.limit!)} utenti: per invitarne altri ${upgrade}.`
    case 'contacts':
      return adding > 1 && r.left
        ? `Puoi aggiungere ancora ${n(r.left)} contatti con il piano ${r.planName} (limite ${n(r.limit!)}): per averne di più ${upgrade}.`
        : `Hai raggiunto i ${n(r.limit!)} contatti del piano ${r.planName}: per aggiungerne altri ${upgrade}.`
    case 'emailsMonth':
      return r.left
        ? `Questo mese puoi mandare ancora ${n(r.left)} email con il piano ${r.planName}: per mandarne di più ${upgrade}.`
        : `Hai già mandato le ${n(r.limit!)} email del mese del piano ${r.planName}: le prossime partono dal mese nuovo, oppure ${upgrade}.`
  }
}

/** null when `adding` more fit in the plan, otherwise the refusal to return. */
export async function checkLimit(accountId: string, kind: LimitKind, adding = 1): Promise<ActionResult<never> | null> {
  const r = await roomFor(accountId, kind)
  if (r.left === null || adding <= r.left) return null
  return fail(limitMessage(r, adding), 'limit_reached')
}

/** Thrown from inside a site request when a new person does not fit: the request is put aside (Task 6, Step 4). */
export class LimitReached extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'LimitReached'
  }
}

export async function assertRoom(accountId: string, kind: LimitKind): Promise<void> {
  const over = await checkLimit(accountId, kind)
  if (over && !over.ok) throw new LimitReached(over.error)
}

export const AUTOMATIONS_PRO_MESSAGE = 'Le automazioni sono nel piano Pro: passa al Pro per accenderle.'

/** Whether the plan includes automations (the Pro, or Simone's custom limits). */
export async function planHasAutomations(accountId: string): Promise<boolean> {
  return (await planOf(accountId))?.limits.automations ?? true
}

/** null when automations may be switched on, otherwise the refusal. */
export async function requireAutomationsPlan(accountId: string): Promise<ActionResult<never> | null> {
  return (await planHasAutomations(accountId)) ? null : fail(AUTOMATIONS_PRO_MESSAGE, 'limit_reached')
}

/** Purchase cost and price lists of the products (tappa 10, choice 4B): on the plans that include them. */
export async function hasProductPricing(accountId: string): Promise<boolean> {
  const p = await planOf(accountId)
  if (!p) return true
  return p.limits.productPricing ?? p.limits.automations
}
