import { grantFor } from '@/features/members/permissions'
import { beforeEach, describe, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { consents, contacts, loyaltyLedger, orders, timelineEvents } from '@/db/schema'
import { createContactFor } from '@/features/contacts/service'
import { recordConsentFor } from '@/features/gdpr/consents'
import { createRewardFor, enrollFor } from '@/features/loyalty/service'
import { siteUpsertContact } from '@/features/site-api/contacts'
import { siteEnroll, siteLoyaltyStatus, siteProgram, siteSetBirthday } from '@/features/site-api/loyalty'
import { siteCreateOrder, siteUpdateOrder } from '@/features/site-api/orders'
import { createSiteKeyFor } from '@/features/sites/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let a: ServiceCtx
let b: ServiceCtx
let siteA: { accountId: string; keyId: string }
let siteB: { accountId: string; keyId: string }

beforeEach(async () => {
  await resetDb()
  const ua = await createTestUser()
  const ub = await createTestUser()
  a = { userId: ua.userId, accountId: (await createTestAccount(ua.userId)).accountId, role: grantFor('titolare') }
  b = { userId: ub.userId, accountId: (await createTestAccount(ub.userId)).accountId, role: grantFor('titolare') }
  const ka = await createSiteKeyFor(a, 'Sito A')
  const kb = await createSiteKeyFor(b, 'Sito B')
  if (!ka.ok || !kb.ok) throw new Error('setup')
  siteA = { accountId: a.accountId, keyId: ka.data.id }
  siteB = { accountId: b.accountId, keyId: kb.data.id }
})

const line = (unitPriceCents: number) => [{ name: 'Margherita', quantity: 1, unitPriceCents }]
const join = { join: true, consentText: 'Acconsento alla raccolta punti' }

describe('site orders', () => {
  test('order from the site twice with the same externalId → one order, one earn after completion', async () => {
    const body = { externalId: 'web-1', person: { name: 'Anna Rossi', phone: '345 123 4567' }, lines: line(2000), loyalty: join }
    const first = await siteCreateOrder(siteA, body)
    const second = await siteCreateOrder(siteA, body)
    expect(first).toMatchObject({ ok: true, data: { created: true, pointsExpected: 20 } })
    expect(second).toMatchObject({ ok: true, data: { created: false } })
    if (!first.ok || !second.ok) return
    expect(second.data.orderId).toBe(first.data.orderId)
    expect(await adminDb.select().from(orders).where(eq(orders.accountId, a.accountId))).toHaveLength(1)

    expect(await siteUpdateOrder(siteA, 'web-1', { status: 'completed' })).toMatchObject({ ok: true })
    const earn = await adminDb
      .select()
      .from(loyaltyLedger)
      .where(and(eq(loyaltyLedger.orderId, first.data.orderId), eq(loyaltyLedger.kind, 'earn')))
    expect(earn.map(l => l.delta)).toEqual([20])
  })

  test('the same externalId sent at the same time creates one order', async () => {
    const body = { externalId: 'web-race', person: { phone: '345 123 4567' }, lines: line(1000) }
    const results = await Promise.all([siteCreateOrder(siteA, body), siteCreateOrder(siteA, body)])
    expect(results.every(r => r.ok)).toBe(true)
    expect(await adminDb.select().from(orders).where(eq(orders.accountId, a.accountId))).toHaveLength(1)
  })

  test('completed twice → points once', async () => {
    await siteCreateOrder(siteA, { externalId: 'web-2', person: { phone: '3451234567' }, lines: line(1500), loyalty: join })
    await siteUpdateOrder(siteA, 'web-2', { status: 'completed' })
    await siteUpdateOrder(siteA, 'web-2', { status: 'completed' })
    const status = await siteLoyaltyStatus(siteA, { phone: '+39 345 123 4567' })
    expect(status).toMatchObject({ ok: true, data: { enrolled: true, points: 15 } })
  })

  test('the site writes no author: timeline says the site did it', async () => {
    await siteCreateOrder(siteA, { externalId: 'web-3', person: { email: 'anna@example.com' }, lines: line(1000) })
    const events = await adminDb.select().from(timelineEvents).where(eq(timelineEvents.accountId, a.accountId))
    expect(events.length).toBeGreaterThan(0)
    expect(events.every(e => e.actorUserId === null)).toBe(true)
    expect(events.find(e => e.kind === 'order')?.data).toMatchObject({ source: 'sito' })
  })

  test('a reward id of another account is refused', async () => {
    const reward = await createRewardFor(b, { name: 'Bibita', cost: 1 })
    if (!reward.ok) throw new Error('setup')
    const r = await siteCreateOrder(siteA, {
      externalId: 'web-4',
      person: { phone: '3451234567' },
      lines: line(1000),
      loyalty: { ...join, rewardId: reward.data.id },
    })
    expect(r).toMatchObject({ ok: false, code: 'not_found' })
    expect(await adminDb.select().from(orders).where(eq(orders.accountId, a.accountId))).toHaveLength(0)
    expect(await adminDb.select().from(loyaltyLedger).where(eq(loyaltyLedger.accountId, a.accountId))).toHaveLength(0)
  })

  test('the site cannot touch an order of another account by externalId', async () => {
    await siteCreateOrder(siteB, { externalId: 'shared-1', person: { phone: '3451234567' }, lines: line(1000) })
    expect(await siteUpdateOrder(siteA, 'shared-1', { status: 'cancelled' })).toMatchObject({ ok: false, code: 'not_found' })
    const [o] = await adminDb.select().from(orders).where(eq(orders.accountId, b.accountId))
    expect(o.status).toBe('pending')
  })

  test('an order needs at least one line and a known person (email or phone)', async () => {
    expect(await siteCreateOrder(siteA, { externalId: 'x', person: { phone: '3451234567' }, lines: [] })).toMatchObject({ ok: false, code: 'invalid' })
    expect(await siteCreateOrder(siteA, { externalId: 'x', person: { name: 'Anna' }, lines: line(100) })).toMatchObject({ ok: false, code: 'invalid' })
  })
})

describe('site people', () => {
  test('a person is matched by phone written differently', async () => {
    const c = await createContactFor(a, { firstName: 'Anna', phone: '+393451234567' })
    if (!c.ok) throw new Error('setup')
    const r = await siteUpsertContact(siteA, { phone: '345 123 4567', email: 'anna@example.com', lastName: 'Rossi' })
    expect(r).toMatchObject({ ok: true, data: { contactId: c.data.id, created: false } })
    const [row] = await adminDb.select().from(contacts).where(eq(contacts.id, c.data.id))
    // empty fields are filled, existing ones are kept
    expect(row).toMatchObject({ firstName: 'Anna', lastName: 'Rossi', email: 'anna@example.com' })
  })

  test('a new person from the site has source "site"', async () => {
    const r = await siteUpsertContact(siteA, { name: 'Marco De Luca', email: 'MARCO@example.com' })
    if (!r.ok) throw new Error(r.error)
    const [row] = await adminDb.select().from(contacts).where(eq(contacts.id, r.data.contactId))
    expect(row).toMatchObject({ firstName: 'Marco', lastName: 'De Luca', email: 'marco@example.com', source: 'site', createdBy: null })
  })

  test('site upsert does not overwrite a revoked consent', async () => {
    const c = await createContactFor(a, { firstName: 'Anna', email: 'anna@example.com' })
    if (!c.ok) throw new Error('setup')
    await recordConsentFor(a, c.data.id, 'email_marketing', 'revoked', 'Telefonata')
    await siteUpsertContact(siteA, { email: 'anna@example.com', consents: { email_marketing: true } })
    const rows = await adminDb.select().from(consents).where(eq(consents.contactId, c.data.id))
    expect(rows.map(r => r.status)).toEqual(['revoked'])
  })

  test('site upsert records a new consent with source "Sito"', async () => {
    const r = await siteUpsertContact(siteA, { email: 'luca@example.com', consents: { email_marketing: true }, consentText: 'Voglio le offerte' })
    if (!r.ok) throw new Error(r.error)
    const rows = await adminDb.select().from(consents).where(eq(consents.contactId, r.data.contactId))
    expect(rows).toMatchObject([{ purpose: 'email_marketing', status: 'granted', source: 'Sito', noticeText: 'Voglio le offerte', recordedBy: null }])
  })
})

describe('site loyalty', () => {
  test('status of an unknown phone is { enrolled: false }', async () => {
    expect(await siteLoyaltyStatus(siteA, { phone: '333 000 0000' })).toEqual({ ok: true, data: { enrolled: false } })
  })

  test('a known person not enrolled looks the same as an unknown one', async () => {
    await createContactFor(a, { firstName: 'Anna', phone: '3451234567' })
    expect(await siteLoyaltyStatus(siteA, { phone: '3451234567' })).toEqual({ ok: true, data: { enrolled: false } })
  })

  test('status shares only points, level, rewards and birthday state: no birthday date, spending or order count', async () => {
    await siteEnroll(siteA, { phone: '3451234567', consentText: 'Acconsento', birthday: { day: 14, month: 3 } })
    const r = await siteLoyaltyStatus(siteA, { phone: '3451234567' })
    if (!r.ok) throw new Error(r.error)
    expect(Object.keys(r.data).sort()).toEqual(['birthdayState', 'enrolled', 'hasBirthday', 'level', 'pendingPoints', 'points', 'rewards'])
  })

  test('status without phone or email is invalid', async () => {
    expect(await siteLoyaltyStatus(siteA, {})).toMatchObject({ ok: false, code: 'invalid' })
  })

  test('a person of another account is not visible', async () => {
    const c = await createContactFor(b, { firstName: 'Anna', phone: '3451234567' })
    if (!c.ok) throw new Error('setup')
    await enrollFor(b, c.data.id, 'Banco')
    expect(await siteLoyaltyStatus(siteA, { phone: '3451234567' })).toEqual({ ok: true, data: { enrolled: false } })
  })

  test('enrolment needs the consent text and records it', async () => {
    expect(await siteEnroll(siteA, { phone: '3451234567', consentText: '' })).toMatchObject({ ok: false, code: 'invalid' })
    const r = await siteEnroll(siteA, { phone: '3451234567', firstName: 'Anna', consentText: 'Acconsento', birthday: { day: 29, month: 2 } })
    expect(r).toMatchObject({ ok: true, data: { enrolled: true } })
    if (!r.ok) return
    const rows = await adminDb.select().from(consents).where(eq(consents.contactId, r.data.contactId))
    expect(rows).toMatchObject([{ purpose: 'loyalty_profiling', status: 'granted', source: 'Sito', noticeText: 'Acconsento' }])
    expect(await siteLoyaltyStatus(siteA, { phone: '3451234567' })).toMatchObject({ ok: true, data: { hasBirthday: true } })
  })

  test('the program lists active rewards and the birthday gift', async () => {
    await createRewardFor(a, { name: 'Bibita', cost: 15 })
    const p = await siteProgram(siteA)
    expect(p).toMatchObject({ ok: true, data: { pointsPerEuro: 1, rewards: [{ name: 'Bibita', cost: 15 }], birthdayGift: null } })
  })

  test('the site sets the birthday once on an enrolled person', async () => {
    expect(await siteSetBirthday(siteA, { phone: '3451234567', birthday: { day: 14, month: 3 } })).toMatchObject({ ok: false, code: 'not_found' })
    await siteEnroll(siteA, { phone: '3451234567', consentText: 'Acconsento' })
    expect(await siteSetBirthday(siteA, { phone: '345 123 4567', birthday: { day: 14, month: 3 } })).toMatchObject({ ok: true })
    expect(await siteSetBirthday(siteA, { phone: '3451234567', birthday: { day: 1, month: 4 } })).toMatchObject({ ok: false, code: 'conflict' })
    expect(await siteSetBirthday(siteA, { phone: '3451234567', birthday: { day: 31, month: 2 } })).toMatchObject({ ok: false, code: 'invalid' })
    expect(await siteLoyaltyStatus(siteA, { phone: '3451234567' })).toMatchObject({ ok: true, data: { hasBirthday: true } })
  })
})
