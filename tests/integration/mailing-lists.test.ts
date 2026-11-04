import { beforeEach, describe, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { consents, contacts, listSubscriptions } from '@/db/schema'
import { grantFor, type PresetKey } from '@/features/members/permissions'
import { createListFor, listFromSegmentFor, listStats, subscribeFor, syncLinkedLists, unsubscribeFor } from '@/features/mailing-lists/service'
import { saveSegmentFor } from '@/features/segments/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let owner: ServiceCtx
let accountId: string
const as: Partial<Record<PresetKey, ServiceCtx>> = {}

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  accountId = (await createTestAccount(o.userId)).accountId
  owner = { userId: o.userId, accountId, role: grantFor('titolare') }
  for (const preset of ['marketing', 'cassa', 'sola_lettura'] as const) {
    const u = await createTestUser()
    await memberWithRole(accountId, u.userId, preset)
    as[preset] = { userId: u.userId, accountId, role: grantFor(preset) }
  }
})

async function person(name: string, opts: { consent?: boolean; city?: string } = {}) {
  const [c] = await adminDb
    .insert(contacts)
    .values({ accountId, firstName: name, email: `${name.toLowerCase()}@example.com`, address: opts.city ? { city: opts.city } : {} })
    .returning({ id: contacts.id })
  if (opts.consent !== false)
    await adminDb.insert(consents).values({ accountId, contactId: c.id, purpose: 'email_marketing', status: 'granted', source: 'Banco', noticeText: 'x' })
  return c.id
}

async function list(name = 'Newsletter', ctx = owner) {
  const r = await createListFor(ctx, { name })
  if (!r.ok) throw new Error(r.error)
  return r.data.id
}

const statusOf = async (listId: string, contactId: string) =>
  (
    await adminDb
      .select()
      .from(listSubscriptions)
      .where(and(eq(listSubscriptions.listId, listId), eq(listSubscriptions.contactId, contactId)))
  )[0]?.status

describe('subscribing people', () => {
  test('only people with the consent to promotional emails enter, the CRM says how many were skipped', async () => {
    const l = await list()
    const ids = [await person('Anna'), await person('Bruno'), await person('Carla', { consent: false })]
    expect(await subscribeFor(owner, l, ids, 'manual')).toEqual({ ok: true, data: { added: 2, skippedNoConsent: 1, skippedUnsubscribed: 0, already: 0 } })
    expect(await subscribeFor(owner, l, ids, 'manual')).toMatchObject({ ok: true, data: { added: 0, already: 2, skippedNoConsent: 1 } })
  })

  test('who left a list does not come back: not by hand, not from an import', async () => {
    const l = await list()
    const anna = await person('Anna')
    await subscribeFor(owner, l, [anna], 'manual')
    await unsubscribeFor(owner, l, anna)
    expect(await subscribeFor(owner, l, [anna], 'import')).toMatchObject({ ok: true, data: { added: 0, skippedUnsubscribed: 1 } })
    expect(await subscribeFor(owner, l, [anna], 'manual')).toMatchObject({ ok: true, data: { skippedUnsubscribed: 1 } })
    expect(await statusOf(l, anna)).toBe('unsubscribed')
  })

  test('the name of a list is unique in the business', async () => {
    await list('Newsletter')
    expect(await createListFor(owner, { name: 'newsletter' })).toMatchObject({ ok: false, code: 'conflict' })
  })
})

describe('lists from a segment', () => {
  const cagliari = { match: 'all' as const, conditions: [{ field: 'address.city', op: 'eq' as const, value: 'Cagliari' }] }

  async function segment() {
    const r = await saveSegmentFor(owner, { name: 'Cagliari', objectType: 'contact', kind: 'dynamic', definition: cagliari })
    if (!r.ok) throw new Error(r.error)
    return r.data.id
  }

  test('linked: who enters the segment later enters the list; who leaves the segment stays; who unsubscribed stays out', async () => {
    const anna = await person('Anna', { city: 'Cagliari' })
    const bruno = await person('Bruno', { city: 'Cagliari' })
    const seg = await segment()
    const r = await listFromSegmentFor(owner, { name: 'Clienti di Cagliari', segmentId: seg, mode: 'linked' })
    if (!r.ok) throw new Error(r.error)
    const l = r.data.id
    expect(r.data).toMatchObject({ added: 2 })

    const carla = await person('Carla', { city: 'Cagliari' })
    await adminDb
      .update(contacts)
      .set({ address: { city: 'Sassari' } })
      .where(eq(contacts.id, anna))
    await unsubscribeFor(owner, l, bruno)
    await syncLinkedLists(accountId)

    expect(await statusOf(l, carla)).toBe('subscribed')
    expect(await statusOf(l, anna)).toBe('subscribed')
    expect(await statusOf(l, bruno)).toBe('unsubscribed')
  })

  test('snapshot: the list keeps who was in the segment at that moment', async () => {
    await person('Anna', { city: 'Cagliari' })
    const seg = await segment()
    const r = await listFromSegmentFor(owner, { name: 'Foto di oggi', segmentId: seg, mode: 'snapshot' })
    if (!r.ok) throw new Error(r.error)
    const carla = await person('Carla', { city: 'Cagliari' })
    await syncLinkedLists(accountId)
    expect(await statusOf(r.data.id, carla)).toBeUndefined()
  })
})

describe('roles', () => {
  test('marketing creates lists, the cash desk cannot', async () => {
    expect(await createListFor(as.marketing!, { name: 'Offerte' })).toMatchObject({ ok: true })
    expect(await createListFor(as.cassa!, { name: 'Offerte 2' })).toMatchObject({ ok: false, code: 'forbidden' })
  })

  test('read only sees the lists but does not subscribe anybody', async () => {
    const l = await list()
    const anna = await person('Anna')
    expect(await withUserDb(as.sola_lettura!.userId, tx => listStats(tx, accountId, l))).toMatchObject({ subscribed: 0 })
    expect(await subscribeFor(as.sola_lettura!, l, [anna], 'manual')).toMatchObject({ ok: false, code: 'forbidden' })
  })
})

test('stats: subscribed, joined and left in the period, and where the subscribed came from', async () => {
  const l = await list()
  const ids = [await person('Anna'), await person('Bruno'), await person('Carla')]
  await subscribeFor(owner, l, ids.slice(0, 2), 'manual')
  await subscribeFor(owner, l, [ids[2]], 'import')
  await unsubscribeFor(owner, l, ids[0])
  const s = await withUserDb(owner.userId, tx => listStats(tx, accountId, l))
  expect(s).toMatchObject({ subscribed: 2, joined30d: 3, left30d: 1 })
  // where the people still subscribed came from (Anna, who left, no longer counts)
  expect(s.bySource).toEqual(
    expect.arrayContaining([
      { source: 'manual', count: 1 },
      { source: 'import', count: 1 },
    ]),
  )
})
