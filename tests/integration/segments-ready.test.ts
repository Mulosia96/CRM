import { eq, sql } from 'drizzle-orm'
import { beforeEach, describe, expect, test } from 'vitest'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { contacts, orderLines, orders } from '@/db/schema'
import { createContactFor } from '@/features/contacts/service'
import { grantFor } from '@/features/members/permissions'
import { createOrderFor } from '@/features/orders/service'
import { saveProductFor } from '@/features/products/service'
import { addToStaticSegmentFor, countFilter, saveSegmentFor, segmentCandidates, staticMembers } from '@/features/segments/service'
import { cleanValues, SEGMENT_TEMPLATES, templateByKey } from '@/features/segments/templates'
import type { FilterGroup } from '@/features/segments/types'
import { createTaskFor } from '@/features/tasks/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

// Plan tappa 10, Task 6 and 7: the starting points of /segmenti/nuovo, the new fields and "Aggiungi" in a static segment.

let ctx: ServiceCtx
const all = (...conditions: FilterGroup['conditions']): FilterGroup => ({ match: 'all', conditions })
const count = (objectType: 'contact' | 'company', def: FilterGroup, c = ctx) => withUserDb(c.userId, tx => countFilter(tx, c.accountId, objectType, def, c.role))

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
})

async function person(firstName: string, extra: Record<string, unknown> = {}) {
  const r = await createContactFor(ctx, { firstName, email: `${firstName.toLowerCase()}@example.com`, ...extra })
  if (!r.ok) throw new Error(r.error)
  return r.data.id
}

describe('new fields', () => {
  test('days since the last purchase, product bought, open tasks, new in the CRM', async () => {
    const anna = await person('Anna')
    const bruno = await person('Bruno')
    await person('Carla')
    const p = await saveProductFor(ctx, null, { name: 'Caffè', unitPriceCents: 900, vatRate: 22 })
    if (!p.ok) throw new Error(p.error)
    const o = await createOrderFor(ctx, { contactId: anna, channel: 'banco', lines: [{ productId: p.data.id, name: 'Caffè', quantity: 1, unitPriceCents: 900 }] })
    await createOrderFor(ctx, { contactId: bruno, channel: 'banco', totalCents: 500 })
    if (!o.ok) throw new Error(o.error)
    await adminDb
      .update(orders)
      .set({ orderedAt: new Date(Date.now() - 120 * 86_400_000) })
      .where(eq(orders.id, o.data.id))
    expect(await count('contact', all({ field: 'orders.days_since_last', op: 'gte', value: 90 }))).toBe(1)
    expect(await count('contact', all({ field: 'orders.product', op: 'has_product', value: p.data.id }))).toBe(1)
    expect(await count('contact', all({ field: 'orders.product', op: 'not_has_product', value: p.data.id }))).toBe(2)
    await createTaskFor(ctx, { title: 'Chiamare', contactId: bruno })
    expect(await count('contact', all({ field: 'tasks.open', op: 'gte', value: 1 }))).toBe(1)
    await adminDb
      .update(contacts)
      .set({ createdAt: new Date(Date.now() - 60 * 86_400_000) })
      .where(eq(contacts.id, anna))
    expect(await count('contact', all({ field: 'created_days', op: 'lte', value: 30 }))).toBe(2)
  })

  test('a role without orders cannot use the product field', async () => {
    const u = (await createTestUser()).userId
    await memberWithRole(ctx.accountId, u, 'marketing')
    const mkt = { userId: u, accountId: ctx.accountId, role: grantFor('marketing') }
    expect(await count('contact', all({ field: 'orders.product', op: 'has_product', value: '00000000-0000-4000-8000-000000000000' }), mkt)).toBe('hidden')
  })
})

describe('starting points', () => {
  test('every template compiles with its defaults and the values are checked', async () => {
    for (const t of SEGMENT_TEMPLATES) {
      const values = { ...t.defaults, ...(t.key === 'companies_province' ? { province: 'MI' } : {}), ...(t.key === 'bought_product' ? { product: '00000000-0000-4000-8000-000000000000' } : {}) }
      const v = cleanValues(t, values)
      expect(v, t.key).not.toBeNull()
      expect(typeof (await count(t.objectType, t.definition(v!))), t.key).toBe('number')
    }
    expect(cleanValues(templateByKey('lapsed')!, { days: -3 })).toBeNull()
    expect(cleanValues(templateByKey('stage')!, { stage: 'boh' })).toBeNull()
  })

  test('a template saved as a dynamic segment keeps working', async () => {
    await person('Dario', { stage: 'sql' })
    const t = templateByKey('sql_no_deal')!
    const r = await saveSegmentFor(ctx, { name: t.name({}), objectType: 'contact', kind: 'dynamic', definition: t.definition({}) })
    expect(r.ok).toBe(true)
    expect(await count('contact', t.definition({}))).toBe(1)
  })
})

describe('static segment', () => {
  test('search among the people already in the CRM, add more at once, the ones inside are not proposed again', async () => {
    const anna = await person('Anna')
    const anita = await person('Anita')
    await person('Bruno')
    const s = await saveSegmentFor(ctx, { name: 'Cena', objectType: 'contact', kind: 'static' })
    if (!s.ok) throw new Error(s.error)
    const found = await withUserDb(ctx.userId, tx => segmentCandidates(tx, ctx.accountId, s.data.id, 'contact', 'an'))
    expect(found.map(f => f.label).sort()).toEqual(['Anita', 'Anna'])
    expect(await addToStaticSegmentFor(ctx, s.data.id, [anna, anita])).toMatchObject({ ok: true, data: { added: 2 } })
    expect(await withUserDb(ctx.userId, tx => segmentCandidates(tx, ctx.accountId, s.data.id, 'contact', 'an'))).toEqual([])
    const members = await withUserDb(ctx.userId, tx => staticMembers(tx, ctx.accountId, s.data.id, 'contact'))
    expect(members.total).toBe(2)
    // Another business: its people are never found.
    const other = await createTestUser()
    const otherCtx = { userId: other.userId, accountId: (await createTestAccount(other.userId)).accountId, role: grantFor('titolare') }
    expect(await withUserDb(otherCtx.userId, tx => segmentCandidates(tx, otherCtx.accountId, s.data.id, 'contact', 'an'))).toEqual([])
  })
})

test('25.000 contacts: stage and product bought under 1 second', async () => {
  const p = await saveProductFor(ctx, null, { name: 'Caffè', unitPriceCents: 900, vatRate: 22 })
  if (!p.ok) throw new Error(p.error)
  const stages = ['lead', 'mql', 'sql', 'customer'] as const
  for (let i = 0; i < 25_000; i += 2_500) {
    const inserted = await adminDb
      .insert(contacts)
      .values(Array.from({ length: 2_500 }, (_, j) => ({ accountId: ctx.accountId, firstName: `Persona ${i + j}`, stage: stages[(i + j) % 4] })))
      .returning({ id: contacts.id })
    // One person in ten bought: 2.500 orders with the product, the others with a line written by hand.
    const buyers = inserted.filter((_, j) => j % 10 === 0)
    const placed = await adminDb
      .insert(orders)
      .values(buyers.map(b => ({ accountId: ctx.accountId, contactId: b.id, channel: 'banco' as const, status: 'completed' as const, totalCents: 900, paidCents: 900 })))
      .returning({ id: orders.id })
    await adminDb
      .insert(orderLines)
      .values(placed.map((o, j) => ({ accountId: ctx.accountId, orderId: o.id, name: 'Caffè', productId: j % 2 === 0 ? p.data.id : null, quantity: 1, unitPriceCents: 900 })))
  }
  await adminDb.execute(sql`analyze contacts; analyze orders; analyze order_lines`)
  const started = performance.now()
  const n = await count('contact', all({ field: 'stage', op: 'eq', value: 'customer' }, { field: 'orders.product', op: 'has_product', value: p.data.id }))
  const elapsed = performance.now() - started
  expect(n).toBeGreaterThan(0)
  expect(elapsed).toBeLessThan(1000)
}, 180_000)
