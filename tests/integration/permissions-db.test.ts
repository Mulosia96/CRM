import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { accounts, auditLog, contacts, loyaltyCards, loyaltyLedger, loyaltyRewards, orders, siteKeys, tags, timelineEvents } from '@/db/schema'
import { mergeContactsFor } from '@/features/contacts/merge'
import { grantFor, type PresetKey } from '@/features/members/permissions'
import { createSiteKeyFor } from '@/features/sites/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let accountId: string
let owner: ServiceCtx
const user: Partial<Record<PresetKey, string>> = {}
let anna: string

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  accountId = (await createTestAccount(o.userId)).accountId
  owner = { userId: o.userId, accountId, role: grantFor('titolare') }
  for (const preset of ['responsabile', 'collaboratore', 'cassa', 'marketing'] as const) {
    const u = await createTestUser()
    await memberWithRole(accountId, u.userId, preset)
    user[preset] = u.userId
  }
  const [c] = await adminDb.insert(contacts).values({ accountId, firstName: 'Anna' }).returning({ id: contacts.id })
  anna = c.id
  await adminDb.insert(orders).values({ accountId, contactId: anna, channel: 'banco', status: 'completed', totalCents: 1000, paidCents: 1000 })
  await adminDb.insert(loyaltyCards).values({ accountId, contactId: anna, enrolledVia: 'cassa' })
  await adminDb.insert(loyaltyLedger).values({ accountId, contactId: anna, delta: 10, kind: 'adjust', note: 'x' })
})

const as = <T>(preset: PresetKey, fn: Parameters<typeof withUserDb<T>>[1]) => withUserDb(user[preset]!, fn)

describe('marketing does not see orders and points, even asking the database', () => {
  test('timeline events about orders and points are not readable, the others are', async () => {
    await adminDb.insert(timelineEvents).values([
      { accountId, entityType: 'contact', entityId: anna, kind: 'order', data: { total: '10,00 €' } },
      { accountId, entityType: 'contact', entityId: anna, kind: 'points', data: { delta: 10 } },
      { accountId, entityType: 'contact', entityId: anna, kind: 'loyalty_joined', data: {} },
      { accountId, entityType: 'contact', entityId: anna, kind: 'note', data: { text: 'Ciao' } },
    ])
    const kinds = (preset: PresetKey) => as(preset, async tx => (await tx.select({ kind: timelineEvents.kind }).from(timelineEvents)).map(e => e.kind).sort())
    // The completed order of the setup moved Anna to "Cliente" (tappa 10): the stage is a field of the person,
    // visible to every role like the person; the order itself stays hidden.
    expect(await kinds('marketing')).toEqual(['note', 'stage'])
    expect(await kinds('cassa')).toEqual(['loyalty_joined', 'note', 'order', 'points', 'stage'])
  })

  test('select returns nothing', async () => {
    expect(await as('marketing', tx => tx.select().from(orders))).toEqual([])
    expect(await as('marketing', tx => tx.select().from(loyaltyLedger))).toEqual([])
    expect(await as('marketing', tx => tx.select().from(loyaltyCards))).toEqual([])
    // the contact itself is visible
    expect(await as('marketing', tx => tx.select().from(contacts))).toHaveLength(1)
  })

  test('insert is refused', async () => {
    await expect(
      as('marketing', tx => tx.insert(orders).values({ accountId, channel: 'banco', status: 'completed', totalCents: 1, paidCents: 1 })),
    ).rejects.toThrow()
  })

  test('merging contacts needs the orders and cash-desk permissions too', async () => {
    const [b] = await adminDb.insert(contacts).values({ accountId, firstName: 'Anna bis' }).returning({ id: contacts.id })
    const mk: ServiceCtx = { userId: user.marketing!, accountId, role: grantFor('marketing') }
    expect(await mergeContactsFor(mk, b.id, anna)).toMatchObject({ ok: false, code: 'forbidden' })
  })
})

describe('cassa', () => {
  test('sees orders and points', async () => {
    expect(await as('cassa', tx => tx.select().from(orders))).toHaveLength(1)
    expect(await as('cassa', tx => tx.select().from(loyaltyLedger))).toHaveLength(1)
  })
  test('cannot add a reward', async () => {
    await expect(as('cassa', tx => tx.insert(loyaltyRewards).values({ accountId, name: 'Gratis', cost: 1 }))).rejects.toThrow()
  })
})

describe('responsabile', () => {
  test('revokes a site key and reads the activity log', async () => {
    const k = await createSiteKeyFor(owner, 'Sito')
    if (!k.ok) throw new Error(k.error)
    const updated = await as('responsabile', tx => tx.update(siteKeys).set({ revokedAt: new Date() }).where(eq(siteKeys.id, k.data.id)).returning())
    expect(updated).toHaveLength(1)
    expect((await as('responsabile', tx => tx.select().from(auditLog))).length).toBeGreaterThan(0)
  })
})

describe('collaboratore', () => {
  test('creates a tag but cannot rename it', async () => {
    const [t] = await as('collaboratore', tx => tx.insert(tags).values({ accountId, name: 'VIP' }).returning())
    expect(t).toBeDefined()
    expect(await as('collaboratore', tx => tx.update(tags).set({ name: 'Clienti VIP' }).where(eq(tags.id, t.id)).returning())).toEqual([])
  })
  test('cannot change the parts of the CRM nor read the activity log', async () => {
    expect(await as('collaboratore', tx => tx.update(accounts).set({ name: 'Mia' }).returning())).toEqual([])
    expect(await as('collaboratore', tx => tx.select().from(auditLog))).toEqual([])
  })
})
