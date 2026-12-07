import 'server-only'
import { createClient } from '@supabase/supabase-js'
import { asc, desc, eq, sql } from 'drizzle-orm'
import { authUsers } from 'drizzle-orm/supabase'
import { z } from 'zod'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { accounts, billingEvents, plans, subscriptions, supportGrants, type AccountPlanStatus, type BillingPeriod, type PlanKey, type PlanLimits } from '@/db/schema'
import { recordAudit } from '@/features/audit/record'
import { pauseAutomationsOutsidePlan } from '@/features/billing/apply'
import { effectiveLimits } from '@/features/billing/status'
import { usageOf, usageOfMany, type Usage } from '@/features/billing/usage'
import { aiUsageOfMany } from '@/features/ai/credits'
import { fail, ok, type ActionResult } from '@/lib/action-result'

// What Simone does from his panel (plan tappa 8, Task 9). Runs as the system: the caller checked requireAdmin.
// Every change to an account goes in that account's register as "account_changed_by_admin".

export type AdminAccountRow = {
  id: string
  name: string
  ownerEmail: string | null
  planKey: PlanKey
  status: AccountPlanStatus
  freeUntil: Date | null
  contacts: number
  emailsMonth: number
  /** AI credits used this month and their estimated cost in millionths of a dollar (plan tappa 9, Task 3). */
  aiCredits: number
  aiCostMicroUsd: number
  limits: PlanLimits
  createdAt: Date
  lastSignInAt: Date | null
  nearLimits: boolean
}

type RawRow = {
  id: string
  name: string
  owner_email: string | null
  plan_key: PlanKey
  status: AccountPlanStatus
  free_until: string | null
  plan_limits: PlanLimits
  custom_limits: Partial<PlanLimits> | null
  created_at: string
  last_sign_in_at: string | null
}

const near = (used: number, limit: number | null) => limit !== null && limit > 0 && used >= limit * 0.8

export async function listAccounts(filter: { status?: string; near?: boolean } = {}): Promise<AdminAccountRow[]> {
  const rows = (await adminDb.execute<RawRow>(sql`
    select a.id, a.name, s.plan_key, s.status, s.free_until, p.limits as plan_limits, s.custom_limits, a.created_at,
      (select u.email from memberships m join roles r on r.id = m.role_id and r.preset = 'titolare' join auth.users u on u.id = m.user_id
        where m.account_id = a.id order by m.created_at limit 1) as owner_email,
      (select max(u.last_sign_in_at) from memberships m join auth.users u on u.id = m.user_id where m.account_id = a.id) as last_sign_in_at
    from accounts a join subscriptions s on s.account_id = a.id join plans p on p.key = s.plan_key
    order by a.created_at desc`)) as unknown as RawRow[]
  const out: AdminAccountRow[] = []
  const shown = filter.status ? rows.filter(r => r.status === filter.status) : rows
  const [usages, ai] = await Promise.all([usageOfMany(shown.map(r => r.id)), aiUsageOfMany(shown.map(r => r.id))])
  for (const r of shown) {
    const limits = effectiveLimits(r.plan_limits, r.custom_limits)
    const usage: Usage = usages.get(r.id)!
    const isNear = near(usage.users, limits.users) || near(usage.contacts, limits.contacts) || near(usage.emailsMonth, limits.emailsMonth)
    if (filter.near && !isNear) continue
    out.push({
      id: r.id,
      name: r.name,
      ownerEmail: r.owner_email,
      planKey: r.plan_key,
      status: r.status,
      freeUntil: r.free_until ? new Date(r.free_until) : null,
      contacts: usage.contacts,
      emailsMonth: usage.emailsMonth,
      aiCredits: ai.get(r.id)?.credits ?? 0,
      aiCostMicroUsd: ai.get(r.id)?.cost ?? 0,
      limits,
      createdAt: new Date(r.created_at),
      lastSignInAt: r.last_sign_in_at ? new Date(r.last_sign_in_at) : null,
      nearLimits: isNear,
    })
  }
  return out
}

export async function accountDetail(accountId: string) {
  const [row] = (await listAccounts()).filter(a => a.id === accountId)
  if (!row) return null
  const [sub] = await adminDb.select().from(subscriptions).where(eq(subscriptions.accountId, accountId))
  const events = await adminDb.select().from(billingEvents).where(eq(billingEvents.accountId, accountId)).orderBy(desc(billingEvents.occurredAt)).limit(30)
  const [grant] = await adminDb
    .select({ expiresAt: supportGrants.expiresAt })
    .from(supportGrants)
    .where(sql`${supportGrants.accountId} = ${accountId} and ${supportGrants.revokedAt} is null and ${supportGrants.expiresAt} > now()`)
    .orderBy(desc(supportGrants.expiresAt))
    .limit(1)
  const [acc] = await adminDb.select({ modules: accounts.modules }).from(accounts).where(eq(accounts.id, accountId))
  return { ...row, subscription: sub, usage: await usageOf(accountId), events, supportUntil: grant?.expiresAt ?? null, growth: !!acc?.modules.growth }
}

async function changed(adminId: string, accountId: string, details: Record<string, unknown>) {
  await adminDb.transaction(tx => recordAudit(tx, { accountId, actorUserId: adminId, action: 'account_changed_by_admin', details }))
}

/** Free months: until then the account works whatever Stripe says (0 takes them away). */
export async function setFreeMonths(adminId: string, accountId: string, months: number, now = new Date()): Promise<ActionResult<null>> {
  if (!Number.isInteger(months) || months < 0 || months > 120) return fail('Scegli da 0 a 120 mesi', 'invalid')
  const until = months === 0 ? null : new Date(new Date(now).setMonth(now.getMonth() + months))
  const rows = await adminDb.update(subscriptions).set({ freeUntil: until, updatedAt: now }).where(eq(subscriptions.accountId, accountId)).returning()
  if (rows.length === 0) return fail('Account non trovato', 'not_found')
  await changed(adminId, accountId, { freeUntil: until?.toISOString() ?? null })
  return ok(null)
}

/** One more free month (a referral gift, tappa 17): from the end of the free months still running, or from today. */
export async function giftMonth(adminId: string, accountId: string, now = new Date()): Promise<ActionResult<{ until: Date }>> {
  const [sub] = await adminDb.select({ freeUntil: subscriptions.freeUntil }).from(subscriptions).where(eq(subscriptions.accountId, accountId))
  if (!sub) return fail('Account non trovato', 'not_found')
  const from = sub.freeUntil && sub.freeUntil > now ? sub.freeUntil : now
  const until = new Date(new Date(from).setMonth(from.getMonth() + 1))
  await adminDb.update(subscriptions).set({ freeUntil: until, updatedAt: now }).where(eq(subscriptions.accountId, accountId))
  await changed(adminId, accountId, { freeUntil: until.toISOString(), gift: 'passaparola' })
  return ok({ until })
}

/** "Farsi trovare" (tappa 17) is switched on only from here (choice 1A). */
export async function setGrowth(adminId: string, accountId: string, on: boolean): Promise<ActionResult<null>> {
  const rows = await adminDb
    .update(accounts)
    .set({ modules: sql`${accounts.modules} || ${JSON.stringify({ growth: on })}::jsonb` })
    .where(eq(accounts.id, accountId))
    .returning({ id: accounts.id })
  if (rows.length === 0) return fail('Account non trovato', 'not_found')
  await changed(adminId, accountId, { growth: on })
  return ok(null)
}

/** The accounts whose owner has one of these emails (to give the referral gift to the right account). */
export async function accountsByOwnerEmail(emails: string[]): Promise<Map<string, { id: string; name: string }>> {
  const list = [...new Set(emails.map(e => e.toLowerCase()))]
  if (list.length === 0) return new Map()
  const rows = (await adminDb.execute(sql`
    select distinct on (lower(u.email)) lower(u.email) as email, a.id, a.name
    from accounts a join memberships m on m.account_id = a.id join roles r on r.id = m.role_id and r.preset = 'titolare'
    join auth.users u on u.id = m.user_id
    where lower(u.email) in (${sql.join(list.map(e => sql`${e}`), sql`, `)})
    order by lower(u.email), a.created_at`)) as unknown as { email: string; id: string; name: string }[]
  return new Map(rows.map(r => [r.email, { id: r.id, name: r.name }]))
}

const limitsInput = z.object({
  users: z.number().int().min(0).nullable().optional(),
  contacts: z.number().int().min(0).nullable().optional(),
  emailsMonth: z.number().int().min(0).nullable().optional(),
  automations: z.boolean().optional(),
  aiCredits: z.number().int().min(0).nullable().optional(),
  productPricing: z.boolean().optional(),
})

/** Limits above (or below) the plan for one account; an empty object goes back to the plan's. */
export async function setCustomLimits(adminId: string, accountId: string, input: unknown): Promise<ActionResult<null>> {
  const p = limitsInput.safeParse(input)
  if (!p.success) return fail('Limiti non validi', 'invalid')
  const custom = Object.fromEntries(Object.entries(p.data).filter(([, v]) => v !== undefined))
  const rows = await adminDb
    .update(subscriptions)
    .set({ customLimits: Object.keys(custom).length ? custom : null, updatedAt: new Date() })
    .where(eq(subscriptions.accountId, accountId))
    .returning()
  if (rows.length === 0) return fail('Account non trovato', 'not_found')
  await changed(adminId, accountId, { customLimits: custom })
  return ok(null)
}

/** A plan without payment, for the customers followed in person: active, never touched by Stripe events older than now. */
export async function changePlanByAdmin(adminId: string, accountId: string, plan: string, period: string): Promise<ActionResult<null>> {
  if ((plan !== 'base' && plan !== 'pro') || (period !== 'month' && period !== 'year')) return fail('Piano non valido', 'invalid')
  return adminDb.transaction(async tx => {
    const [sub] = await tx.select().from(subscriptions).where(eq(subscriptions.accountId, accountId)).for('update')
    if (!sub) return fail('Account non trovato', 'not_found')
    const now = new Date()
    await tx
      .update(subscriptions)
      .set({
        planKey: plan as PlanKey,
        period: period as BillingPeriod,
        ...(sub.status === 'suspended' ? {} : { status: 'active' as const }),
        deleteAfter: null,
        lastEventAt: now,
        updatedAt: now,
      })
      .where(eq(subscriptions.accountId, accountId))
    if (plan !== sub.planKey) await pauseAutomationsOutsidePlan(tx, accountId, plan as PlanKey, sub.customLimits)
    await recordAudit(tx, { accountId, actorUserId: adminId, action: 'account_changed_by_admin', details: { plan, period } })
    return ok(null)
  })
}

export async function suspendAccount(adminId: string, accountId: string, reason: string): Promise<ActionResult<null>> {
  const why = reason.trim()
  if (why.length < 3) return fail('Scrivi il motivo della sospensione', 'invalid')
  const [sub] = await adminDb.select().from(subscriptions).where(eq(subscriptions.accountId, accountId))
  if (!sub) return fail('Account non trovato', 'not_found')
  if (sub.status === 'suspended') return fail('L’account è già sospeso', 'conflict')
  await adminDb
    .update(subscriptions)
    .set({ status: 'suspended', suspendedFrom: sub.status, suspendedReason: why.slice(0, 500), updatedAt: new Date() })
    .where(eq(subscriptions.accountId, accountId))
  await changed(adminId, accountId, { suspended: why.slice(0, 500) })
  return ok(null)
}

export async function unsuspendAccount(adminId: string, accountId: string): Promise<ActionResult<null>> {
  const [sub] = await adminDb.select().from(subscriptions).where(eq(subscriptions.accountId, accountId))
  if (!sub) return fail('Account non trovato', 'not_found')
  if (sub.status !== 'suspended') return fail('L’account non è sospeso', 'conflict')
  await adminDb
    .update(subscriptions)
    .set({ status: sub.suspendedFrom ?? 'read_only', suspendedFrom: null, suspendedReason: null, updatedAt: new Date() })
    .where(eq(subscriptions.accountId, accountId))
  await changed(adminId, accountId, { suspended: false })
  return ok(null)
}

const newAccountInput = z.object({
  name: z.string().trim().min(2, 'Scrivi il nome dell’attività').max(120),
  email: z.string().trim().toLowerCase().email('Scrivi un’email valida'),
  plan: z.enum(['base', 'pro']),
  freeMonths: z.number().int().min(0).max(120),
})

/** Days of support access a new account created by Simone gives him, to import the data before the invite (Claude's choice). */
export const NEW_ACCOUNT_SUPPORT_DAYS = 7

/**
 * A new account for a customer: the owner gets the invite (the same email as the invites of tappa 3) and accepts the
 * terms at the first entry. Simone gets 7 days of support access to prepare it.
 */
export async function createClientAccount(adminId: string, input: unknown): Promise<ActionResult<{ accountId: string }>> {
  const p = newAccountInput.safeParse(input)
  if (!p.success) return fail(p.error.issues[0]?.message ?? 'Dati non validi', 'invalid')
  const { name, email, plan, freeMonths } = p.data
  let [user] = await adminDb.select({ id: authUsers.id }).from(authUsers).where(eq(authUsers.email, email))
  if (!user) {
    const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '')
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, site ? { redirectTo: `${site}/password/nuova` } : undefined)
    if (error || !data.user) return fail('Non è stato possibile mandare l’invito. Riprova tra poco.')
    user = { id: data.user.id }
  }
  // The account is created as its owner would create it (same function as the sign up).
  const accountId = await withUserDb(user.id, async tx => {
    const [row] = (await tx.execute<{ id: string }>(sql`select public.create_account_with_owner(${name}) as id`)) as unknown as { id: string }[]
    return row.id
  })
  const now = new Date()
  const freeUntil = freeMonths > 0 ? new Date(new Date(now).setMonth(now.getMonth() + freeMonths)) : null
  await adminDb
    .update(subscriptions)
    .set({ planKey: plan, ...(freeUntil ? { status: 'active' as const, freeUntil } : {}), updatedAt: now })
    .where(eq(subscriptions.accountId, accountId))
  await adminDb.insert(supportGrants).values({ accountId, grantedBy: adminId, expiresAt: new Date(now.getTime() + NEW_ACCOUNT_SUPPORT_DAYS * 86_400_000) })
  await changed(adminId, accountId, { created: true, plan, freeMonths })
  return ok({ accountId })
}

const planInput = z.object({
  name: z.string().trim().min(1).max(40),
  monthlyCents: z.number().int().min(0),
  yearlyCents: z.number().int().min(0),
  limits: z.object({
    users: z.number().int().min(1).nullable(),
    contacts: z.number().int().min(1).nullable(),
    emailsMonth: z.number().int().min(0).nullable(),
    automations: z.boolean(),
    aiCredits: z.number().int().min(0).nullable(),
    productPricing: z.boolean().optional(),
  }),
})

export async function listPlans() {
  return adminDb.select().from(plans).orderBy(asc(plans.monthlyCents))
}

/** The prices shown in the CRM and the limits (Stripe's prices are changed in Stripe). */
export async function updatePlan(key: string, input: unknown): Promise<ActionResult<null>> {
  if (key !== 'base' && key !== 'pro') return fail('Piano non trovato', 'not_found')
  const p = planInput.safeParse(input)
  if (!p.success) return fail(p.error.issues[0]?.message ?? 'Dati non validi', 'invalid')
  await adminDb
    .update(plans)
    .set({ ...p.data, updatedAt: new Date() })
    .where(eq(plans.key, key))
  return ok(null)
}

/** What needs Simone: failed payments, sends suspended for spam, accounts near their limits (support tickets: Task 10). */
export async function alerts() {
  const accounts = await listAccounts()
  const suspendedSends = (await adminDb.execute<{ account_id: string; name: string; suspended_at: string }>(sql`
    select e.account_id, a.name, e.suspended_at from email_settings e join accounts a on a.id = e.account_id
    where e.suspended_at is not null order by e.suspended_at desc`)) as unknown as { account_id: string; name: string; suspended_at: string }[]
  return {
    pastDue: accounts.filter(a => a.status === 'past_due'),
    nearLimits: accounts.filter(a => a.nearLimits),
    suspendedSends: suspendedSends.map(s => ({ accountId: s.account_id, name: s.name, at: new Date(s.suspended_at) })),
  }
}

