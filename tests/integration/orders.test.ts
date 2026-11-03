import { grantFor } from '@/features/members/permissions'
import { beforeEach, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { orders } from '@/db/schema'
import { createContactFor } from '@/features/contacts/service'
import { cancelOrderTx, completeOrderTx, createOrderFor, getOrder, listOrders } from '@/features/orders/service'
import { listTimeline } from '@/features/timeline/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let ctx: ServiceCtx
let anna: string

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
  const c = await createContactFor(ctx, { firstName: 'Anna' })
  if (!c.ok) throw new Error('setup')
  anna = c.data.id
})

test('total is the sum of lines; paid excludes reward lines', async () => {
  const r = await createOrderFor(ctx, {
    contactId: anna,
    channel: 'banco',
    lines: [
      { name: 'Margherita', quantity: 2, unitPriceCents: 650 },
      { name: 'Bibita omaggio', quantity: 1, unitPriceCents: 0, isReward: true },
    ],
  })
  if (!r.ok) throw new Error(r.error)
  const o = await withUserDb(ctx.userId, tx => getOrder(tx, ctx.accountId, r.data.id))
  expect(o).toMatchObject({ totalCents: 1300, paidCents: 1300, status: 'completed', channel: 'banco' })
  expect(o?.lines.map(l => l.name)).toEqual(['Margherita', 'Bibita omaggio'])
})

test('an amount without lines is accepted', async () => {
  const r = await createOrderFor(ctx, { contactId: anna, channel: 'banco', totalCents: 2000 })
  if (!r.ok) throw new Error(r.error)
  expect((await withUserDb(ctx.userId, tx => getOrder(tx, ctx.accountId, r.data.id)))?.totalCents).toBe(2000)
})

test('a negative amount is refused', async () => {
  expect(await createOrderFor(ctx, { contactId: anna, channel: 'banco', totalCents: -5 })).toMatchObject({ ok: false, code: 'invalid' })
})

test('an order is written in the timeline of the person', async () => {
  await createOrderFor(ctx, { contactId: anna, channel: 'banco', totalCents: 1000 })
  const { items } = await withUserDb(ctx.userId, tx => listTimeline(tx, ctx.accountId, 'contact', anna))
  expect(items.map(i => i.kind)).toContain('order')
})

test('completing twice says already; cancelling a completed order is refused', async () => {
  const r = await createOrderFor(ctx, { contactId: anna, channel: 'sito', totalCents: 1000 }, 'pending')
  if (!r.ok) throw new Error(r.error)
  const t = { accountId: ctx.accountId, userId: ctx.userId }
  expect(await withUserDb(ctx.userId, tx => completeOrderTx(tx, t, r.data.id))).toBe('completed')
  expect(await withUserDb(ctx.userId, tx => completeOrderTx(tx, t, r.data.id))).toBe('already')
  expect(await withUserDb(ctx.userId, tx => cancelOrderTx(tx, t, r.data.id))).toBe('refused')
})

test('cancelling a pending order twice says already the second time', async () => {
  const r = await createOrderFor(ctx, { contactId: anna, channel: 'sito', totalCents: 1000 }, 'pending')
  if (!r.ok) throw new Error(r.error)
  const t = { accountId: ctx.accountId, userId: ctx.userId }
  expect(await withUserDb(ctx.userId, tx => cancelOrderTx(tx, t, r.data.id))).toBe('cancelled')
  expect(await withUserDb(ctx.userId, tx => cancelOrderTx(tx, t, r.data.id))).toBe('already')
  expect(await withUserDb(ctx.userId, tx => completeOrderTx(tx, t, r.data.id))).toBe('cancelled')
})

test('listOrders does not show orders of other accounts', async () => {
  await createOrderFor(ctx, { contactId: anna, channel: 'banco', totalCents: 1000 })
  const other = await createTestUser()
  const otherAccount = (await createTestAccount(other.userId)).accountId
  const { total } = await withUserDb(ctx.userId, tx => listOrders(tx, otherAccount, { page: 1, pageSize: 10 }))
  expect(total).toBe(0)
})

test('the same external id twice in one account is refused by the database', async () => {
  await adminDb
    .insert(orders)
    .values({ accountId: ctx.accountId, externalId: 'x-1', channel: 'sito', status: 'pending', totalCents: 0, paidCents: 0, orderedAt: new Date() })
  await expect(
    adminDb
      .insert(orders)
      .values({ accountId: ctx.accountId, externalId: 'x-1', channel: 'sito', status: 'pending', totalCents: 0, paidCents: 0, orderedAt: new Date() }),
  ).rejects.toThrow()
  const rows = await adminDb.select().from(orders).where(eq(orders.externalId, 'x-1'))
  expect(rows).toHaveLength(1)
})
