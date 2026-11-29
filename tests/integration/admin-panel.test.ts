import { grantFor } from '@/features/members/permissions'
import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { auditLog, memberships, plans, platformAdmins, subscriptions, supportGrants } from '@/db/schema'
import { isPlatformAdmin } from '@/features/admin/guard'
import {
  accountDetail,
  alerts,
  changePlanByAdmin,
  createClientAccount,
  listAccounts,
  setCustomLimits,
  setFreeMonths,
  suspendAccount,
  unsuspendAccount,
  updatePlan,
} from '@/features/admin/service'
import { fakeCheckout, fakePortal } from '@/features/billing/fake'
import { checkLimit } from '@/features/billing/limits'
import { accountWritable } from '@/features/billing/writable'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let ctx: ServiceCtx
let adminId: string

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId, 'Ferramenta Pinna')).accountId, role: grantFor('titolare') }
  adminId = (await createTestUser()).userId
  await adminDb.insert(platformAdmins).values({ userId: adminId })
})

const sub = async (id = ctx.accountId) => (await adminDb.select().from(subscriptions).where(eq(subscriptions.accountId, id)))[0]
const changes = async (id = ctx.accountId) =>
  (await adminDb.select().from(auditLog).where(eq(auditLog.accountId, id))).filter(a => a.action === 'account_changed_by_admin').length

describe('Simone’s panel', () => {
  test('only platform admins are admins', async () => {
    expect(await isPlatformAdmin(adminId)).toBe(true)
    expect(await isPlatformAdmin(ctx.userId)).toBe(false)
  })

  test('the list shows owner, plan, state and usage; the card shows the payment events', async () => {
    await fakeCheckout(ctx.accountId, 'base', 'month', 'card')
    const [row] = await listAccounts()
    expect(row).toMatchObject({ name: 'Ferramenta Pinna', planKey: 'base', status: 'active', contacts: 0, ownerEmail: expect.stringContaining('@') })
    expect(await listAccounts({ status: 'trialing' })).toEqual([])
    const detail = await accountDetail(ctx.accountId)
    expect(detail?.events.map(e => e.type)).toEqual(expect.arrayContaining(['checkout.session.completed', 'invoice.paid']))
  })

  test('free months, custom limits and a plan without payment, each in the register', async () => {
    await adminDb
      .update(subscriptions)
      .set({ status: 'read_only', trialEndsAt: new Date(Date.now() - 1000) })
      .where(eq(subscriptions.accountId, ctx.accountId))
    expect(await accountWritable(ctx.accountId)).toBe(false)
    expect((await setFreeMonths(adminId, ctx.accountId, 3)).ok).toBe(true)
    expect(await accountWritable(ctx.accountId)).toBe(true)
    expect((await setCustomLimits(adminId, ctx.accountId, { contacts: 0 })).ok).toBe(true)
    expect(await checkLimit(ctx.accountId, 'contacts')).toMatchObject({ code: 'limit_reached' })
    expect((await changePlanByAdmin(adminId, ctx.accountId, 'base', 'year')).ok).toBe(true)
    expect(await sub()).toMatchObject({ planKey: 'base', period: 'year', status: 'active' })
    expect(await changes()).toBe(3)
  })

  test('a suspended account stays suspended until Simone lifts it, then goes back to what Stripe says', async () => {
    await fakeCheckout(ctx.accountId, 'pro', 'month', 'card')
    expect((await suspendAccount(adminId, ctx.accountId, 'Spam ripetuto')).ok).toBe(true)
    expect(await accountWritable(ctx.accountId)).toBe(false)
    await fakePortal(ctx.accountId, { kind: 'renewal_failed' })
    expect((await sub()).status).toBe('suspended')
    expect((await unsuspendAccount(adminId, ctx.accountId)).ok).toBe(true)
    expect((await sub()).status).toBe('past_due')
    expect((await alerts()).pastDue.map(a => a.id)).toEqual([ctx.accountId])
  })

  test('a new account for a customer: owner invited, plan and free months, 7 days of support access', async () => {
    const r = await createClientAccount(adminId, { name: 'Bar Centrale', email: 'titolare-bar@test.local', plan: 'pro', freeMonths: 2 })
    if (!r.ok) throw new Error(r.error)
    expect(await sub(r.data.accountId)).toMatchObject({ planKey: 'pro', status: 'active', freeUntil: expect.any(Date) })
    expect(await adminDb.select().from(memberships).where(eq(memberships.accountId, r.data.accountId))).toHaveLength(1)
    const [g] = await adminDb.select().from(supportGrants).where(eq(supportGrants.accountId, r.data.accountId))
    expect((g.expiresAt.getTime() - Date.now()) / 86_400_000).toBeGreaterThan(6.9)
  })

  test('plans: prices and limits change for everyone', async () => {
    const [base] = await adminDb.select().from(plans).where(eq(plans.key, 'base'))
    expect((await updatePlan('base', { name: 'Base', monthlyCents: 2400, yearlyCents: 24000, limits: { ...base.limits, contacts: 6000 } })).ok).toBe(true)
    const [after] = await adminDb.select().from(plans).where(eq(plans.key, 'base'))
    expect(after).toMatchObject({ monthlyCents: 2400, limits: { contacts: 6000 } })
    await adminDb.update(plans).set({ monthlyCents: base.monthlyCents, yearlyCents: base.yearlyCents, limits: base.limits }).where(eq(plans.key, 'base'))
  })
})
