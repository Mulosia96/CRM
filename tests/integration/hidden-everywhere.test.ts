import { beforeEach, describe, expect, test } from 'vitest'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { contacts } from '@/db/schema'
import { enrollFor } from '@/features/loyalty/service'
import { grantFor } from '@/features/members/permissions'
import { placeOrderFor } from '@/features/orders/with-loyalty'
import { FilterError } from '@/features/segments/compile'
import { fieldCatalog } from '@/features/segments/fields'
import { countSegment, filterWhere, saveSegmentFor } from '@/features/segments/service'
import { hiddenKinds, listTimeline } from '@/features/timeline/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let owner: ServiceCtx
let marketing: ServiceCtx
let anna: string

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  const accountId = (await createTestAccount(o.userId)).accountId
  owner = { userId: o.userId, accountId, role: grantFor('titolare') }
  const m = await createTestUser()
  await memberWithRole(accountId, m.userId, 'marketing')
  marketing = { userId: m.userId, accountId, role: grantFor('marketing') }
  const [c] = await adminDb.insert(contacts).values({ accountId, firstName: 'Anna' }).returning({ id: contacts.id })
  anna = c.id
  await enrollFor(owner, anna, 'Banco')
  await placeOrderFor(owner, { contactId: anna, channel: 'banco', totalCents: 1500, status: 'completed' })
})

describe('a role without orders and loyalty', () => {
  test('the timeline shows no orders and no points', async () => {
    const all = await withUserDb(owner.userId, tx => listTimeline(tx, owner.accountId, 'contact', anna))
    expect(all.items.map(i => i.kind)).toEqual(expect.arrayContaining(['order', 'points', 'loyalty_joined']))
    const mk = await withUserDb(marketing.userId, tx => listTimeline(tx, marketing.accountId, 'contact', anna, undefined, hiddenKinds(marketing.role)))
    expect(mk.items.map(i => i.kind)).not.toEqual(expect.arrayContaining(['order']))
    expect(mk.items.some(i => ['order', 'points', 'loyalty_joined'].includes(i.kind))).toBe(false)
    expect(mk.items.length).toBeGreaterThan(0)
  })

  test('the filter catalogue has no order or loyalty fields', () => {
    const fields = fieldCatalog('contact', [], marketing.role).map(f => f.field)
    expect(fields.some(f => f.startsWith('orders.') || f.startsWith('loyalty.'))).toBe(false)
    expect(fieldCatalog('contact', []).some(f => f.field === 'orders.total_12m')).toBe(true)
  })

  test('a filter on spending is refused with a clear message', async () => {
    const def = { match: 'all' as const, conditions: [{ field: 'orders.total_12m', op: 'gt' as const, value: 10 }] }
    await expect(withUserDb(marketing.userId, tx => filterWhere(tx, marketing.accountId, 'contact', def, marketing.role))).rejects.toThrow(FilterError)
    await expect(withUserDb(marketing.userId, tx => filterWhere(tx, marketing.accountId, 'contact', def, marketing.role))).rejects.toThrow(
      'Questo filtro usa dati che il tuo ruolo non vede',
    )
    expect(await saveSegmentFor(marketing, { name: 'Spendaccioni', objectType: 'contact', kind: 'dynamic', definition: def })).toMatchObject({
      ok: false,
      code: 'invalid',
    })
  })

  test("the owner's segment on spending is 'hidden' for marketing, not 'broken'", async () => {
    const def = { match: 'all' as const, conditions: [{ field: 'orders.total_12m', op: 'gt' as const, value: 10 }] }
    const seg = await saveSegmentFor(owner, { name: 'Clienti top', objectType: 'contact', kind: 'dynamic', definition: def })
    if (!seg.ok) throw new Error(seg.error)
    expect(await withUserDb(owner.userId, tx => countSegment(tx, owner.accountId, seg.data.id, owner.role))).toBe(1)
    expect(await withUserDb(marketing.userId, tx => countSegment(tx, marketing.accountId, seg.data.id, marketing.role))).toBe('hidden')
  })
})
