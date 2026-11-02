import { grantFor } from '@/features/members/permissions'
import { beforeEach, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { loyaltyCards, orders } from '@/db/schema'
import { cardStatus, enrollFor } from '@/features/loyalty/service'
import { placeOrderFor } from '@/features/orders/with-loyalty'
import { withUserDb } from '@/db/client'
import { undoBulkOperationFor } from '@/features/bulk-ops/service'
import { mergeContactsFor } from '@/features/contacts/merge'
import { createContactFor, getContact } from '@/features/contacts/service'
import { createTagFor, setEntityTagsFor, tagsOf } from '@/features/tags/service'
import { addNoteFor, listTimeline } from '@/features/timeline/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let ctx: ServiceCtx
let keep: string
let other: string

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
  const a = await createContactFor(ctx, { firstName: 'Mario', lastName: 'Rossi', email: 'mario@gmail.com' })
  const b = await createContactFor(ctx, { firstName: 'Mario', phone: '3451234567', email: 'mario@gmail.com', force: true })
  if (!a.ok || !b.ok) throw new Error('setup')
  keep = a.data.id
  other = b.data.id
  const tag = await createTagFor(ctx, { name: 'VIP', color: 'amber' })
  if (!tag.ok) throw new Error('tag')
  await setEntityTagsFor(ctx, 'contact', other, [tag.data.id])
  await addNoteFor(ctx, 'contact', other, 'Nota sul doppione')
})

const get = (id: string) => withUserDb(ctx.userId, tx => getContact(tx, ctx.accountId, id))

test('merge fills empty fields, moves tags and timeline, trashes the other', async () => {
  const r = await mergeContactsFor(ctx, keep, other)
  expect(r).toMatchObject({ ok: true })
  const kept = await get(keep)
  expect(kept).toMatchObject({ firstName: 'Mario', lastName: 'Rossi', phone: '+393451234567' })
  expect((await withUserDb(ctx.userId, tx => tagsOf(tx, ctx.accountId, 'contact', keep))).map(t => t.name)).toEqual(['VIP'])
  const notes = (await withUserDb(ctx.userId, tx => listTimeline(tx, ctx.accountId, 'contact', keep))).items
  expect(notes.some(n => n.kind === 'note' && n.data.text === 'Nota sul doppione')).toBe(true)
  expect(notes.some(n => n.kind === 'merged')).toBe(true)
  expect(await get(other)).toBeNull()
})

test('undo merge restores both contacts', async () => {
  const r = await mergeContactsFor(ctx, keep, other)
  if (!r.ok) throw new Error(r.error)
  const u = await undoBulkOperationFor(ctx, r.data.operationId)
  expect(u).toMatchObject({ ok: true })
  expect((await get(keep))?.phone).toBeNull()
  expect(await get(other)).not.toBeNull()
  expect(await withUserDb(ctx.userId, tx => tagsOf(tx, ctx.accountId, 'contact', keep))).toEqual([])
  const otherNotes = (await withUserDb(ctx.userId, tx => listTimeline(tx, ctx.accountId, 'contact', other))).items
  expect(otherNotes.some(n => n.kind === 'note')).toBe(true)
})

test('merging a contact with itself is refused', async () => {
  expect(await mergeContactsFor(ctx, keep, keep)).toMatchObject({ ok: false, code: 'invalid' })
})

test('merge moves orders, points and card; undo moves them back', async () => {
  await enrollFor(ctx, other, 'Raccolto di persona')
  const placed = await placeOrderFor(ctx, { contactId: other, channel: 'banco', totalCents: 3000, status: 'completed' })
  if (!placed.ok) throw new Error(placed.error)
  const points = (id: string) => withUserDb(ctx.userId, tx => cardStatus(tx, ctx.accountId, id))

  const r = await mergeContactsFor(ctx, keep, other)
  if (!r.ok) throw new Error(r.error)
  expect((await adminDb.select().from(orders).where(eq(orders.id, placed.data.id)))[0].contactId).toBe(keep)
  expect(await points(keep)).toMatchObject({ enrolled: true, points: 30 })

  expect(await undoBulkOperationFor(ctx, r.data.operationId)).toMatchObject({ ok: true })
  expect((await adminDb.select().from(orders).where(eq(orders.id, placed.data.id)))[0].contactId).toBe(other)
  expect(await points(other)).toMatchObject({ enrolled: true, points: 30 })
  expect(await points(keep)).toMatchObject({ enrolled: false, points: 0 })
})

test('merge keeps the card of the kept person and adds the points of the other', async () => {
  await enrollFor(ctx, keep, 'Raccolto di persona')
  await enrollFor(ctx, other, 'Raccolto di persona')
  await placeOrderFor(ctx, { contactId: keep, channel: 'banco', totalCents: 1000, status: 'completed' })
  await placeOrderFor(ctx, { contactId: other, channel: 'banco', totalCents: 2000, status: 'completed' })
  const r = await mergeContactsFor(ctx, keep, other)
  if (!r.ok) throw new Error(r.error)
  expect(await withUserDb(ctx.userId, tx => cardStatus(tx, ctx.accountId, keep))).toMatchObject({ points: 30 })
  expect(await adminDb.select().from(loyaltyCards).where(eq(loyaltyCards.contactId, keep))).toHaveLength(1)
})
