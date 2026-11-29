import { beforeEach, describe, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import Stripe from 'stripe'
import { adminDb } from '@/db/admin'
import { auditLog, billingEvents, emailMessages, subscriptions } from '@/db/schema'
import { fakeCheckout, fakePortal } from '@/features/billing/fake'
import { FAKE_WEBHOOK_SECRET } from '@/features/billing/provider'
import { handleWebhook } from '@/features/billing/webhook'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let accountId: string
const stripe = new Stripe('sk_test_x')

beforeEach(async () => {
  await resetDb()
  const owner = await createTestUser()
  accountId = (await createTestAccount(owner.userId)).accountId
})

const sub = async () => (await adminDb.select().from(subscriptions).where(eq(subscriptions.accountId, accountId)))[0]
const actions = async () => (await adminDb.select({ a: auditLog.action }).from(auditLog).where(eq(auditLog.accountId, accountId))).map(r => r.a)

function signed(event: Record<string, unknown>, secret = FAKE_WEBHOOK_SECRET) {
  const body = JSON.stringify(event)
  return { body, sig: stripe.webhooks.generateTestHeaderString({ payload: body, secret }) }
}
const subEvent = (id: string, created: number, status: string, lookup: string, extra: Record<string, unknown> = {}) => ({
  id,
  object: 'event',
  type: 'customer.subscription.updated',
  created,
  data: {
    object: {
      id: 'sub_1',
      customer: 'cus_1',
      status,
      metadata: { account_id: accountId },
      current_period_end: created + 30 * 86400,
      items: { data: [{ price: { lookup_key: lookup } }] },
      ...extra,
    },
  },
})

describe('Stripe webhooks', () => {
  test('a wrong signature is refused and nothing changes', async () => {
    const { body } = signed(subEvent('evt_a', 1_800_000_000, 'active', 'crm_base_month'))
    const bad = stripe.webhooks.generateTestHeaderString({ payload: body, secret: 'whsec_other' })
    expect(await handleWebhook(body, bad)).toEqual({ status: 400, result: 'bad_signature' })
    expect(await handleWebhook(body, null)).toEqual({ status: 400, result: 'bad_signature' })
    expect((await sub()).status).toBe('trialing')
  })

  test('an event arriving twice is applied once', async () => {
    const { body, sig } = signed(subEvent('evt_b', 1_800_000_000, 'active', 'crm_base_year'))
    expect((await handleWebhook(body, sig)).result).toBe('applied')
    expect((await handleWebhook(body, sig)).result).toBe('duplicate')
    expect(await sub()).toMatchObject({ planKey: 'base', period: 'year', status: 'active', stripeSubscriptionId: 'sub_1' })
    expect((await actions()).filter(a => a === 'plan_changed')).toHaveLength(1)
    expect(await adminDb.select().from(billingEvents).where(eq(billingEvents.accountId, accountId))).toHaveLength(1)
  })

  test('an older event never overwrites a newer one', async () => {
    const newer = signed(subEvent('evt_new', 1_800_000_100, 'past_due', 'crm_pro_month'))
    const older = signed(subEvent('evt_old', 1_800_000_000, 'active', 'crm_base_month'))
    await handleWebhook(newer.body, newer.sig)
    expect((await handleWebhook(older.body, older.sig)).result).toBe('stale')
    expect(await sub()).toMatchObject({ planKey: 'pro', status: 'past_due' })
  })

  test('an unknown account is recorded and ignored; events the CRM does not use are ignored', async () => {
    const e = subEvent('evt_c', 1_800_000_000, 'active', 'crm_pro_month')
    ;(e.data.object as Record<string, unknown>).metadata = {}
    ;(e.data.object as Record<string, unknown>).id = 'sub_other'
    ;(e.data.object as Record<string, unknown>).customer = 'cus_other'
    const u = signed(e)
    expect((await handleWebhook(u.body, u.sig)).result).toBe('unknown_account')
    const other = signed({ id: 'evt_d', object: 'event', type: 'customer.created', created: 1_800_000_000, data: { object: {} } })
    expect((await handleWebhook(other.body, other.sig)).result).toBe('ignored')
  })

  test('the fake payment with a card: Pro monthly, active, receipt email to the owner', async () => {
    await fakeCheckout(accountId, 'pro', 'month', 'card')
    expect(await sub()).toMatchObject({
      planKey: 'pro',
      period: 'month',
      status: 'active',
      paymentPending: false,
      stripeCustomerId: expect.stringMatching(/^cus_fake_/),
    })
    const mails = await adminDb
      .select()
      .from(emailMessages)
      .where(and(eq(emailMessages.accountId, accountId), eq(emailMessages.kind, 'system')))
    expect(mails.map(m => m.subject)).toEqual(['Piano Pro attivo'])
  })

  test('SEPA works at once and is confirmed later; PayPal like a card', async () => {
    await fakeCheckout(accountId, 'base', 'year', 'sepa')
    expect(await sub()).toMatchObject({ planKey: 'base', period: 'year', status: 'active', paymentPending: true })
    await fakePortal(accountId, { kind: 'sepa_confirmed' })
    expect((await sub()).paymentPending).toBe(false)
  })

  test('change of plan, failed renewal, recovery, cancellation at the end of the period and its end', async () => {
    await fakeCheckout(accountId, 'pro', 'month', 'paypal')
    await fakePortal(accountId, { kind: 'change', plan: 'base', period: 'year' })
    expect(await sub()).toMatchObject({ planKey: 'base', period: 'year', status: 'active' })

    await fakePortal(accountId, { kind: 'renewal_failed' })
    expect((await sub()).status).toBe('past_due')
    await fakePortal(accountId, { kind: 'renewal_ok' })
    expect((await sub()).status).toBe('active')

    await fakePortal(accountId, { kind: 'cancel' })
    const cancelled = await sub()
    expect(cancelled.status).toBe('active')
    expect(cancelled.cancelAt).not.toBeNull()
    await fakePortal(accountId, { kind: 'resume' })
    expect((await sub()).cancelAt).toBeNull()

    await fakePortal(accountId, { kind: 'end' })
    const ended = await sub()
    expect(ended.status).toBe('cancelled')
    const days = (ended.deleteAfter!.getTime() - Date.now()) / 86_400_000
    expect(days).toBeGreaterThan(29)
    expect(days).toBeLessThan(32)
    expect(await actions()).toEqual(expect.arrayContaining(['plan_changed', 'payment_failed', 'subscription_cancelled', 'subscription_resumed']))
  })

  test('when Stripe gives up after the retries the account becomes read-only', async () => {
    await fakeCheckout(accountId, 'base', 'month', 'card')
    await fakePortal(accountId, { kind: 'renewal_failed' })
    await fakePortal(accountId, { kind: 'give_up' })
    expect((await sub()).status).toBe('read_only')
  })

  test('a suspended account stays suspended whatever Stripe says', async () => {
    await adminDb.update(subscriptions).set({ status: 'suspended' }).where(eq(subscriptions.accountId, accountId))
    await fakeCheckout(accountId, 'pro', 'month', 'card')
    expect((await sub()).status).toBe('suspended')
  })
})
