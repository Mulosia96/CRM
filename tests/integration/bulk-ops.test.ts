import { grantFor } from '@/features/members/permissions'
import { beforeEach, describe, expect, test } from 'vitest'
import { eq, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { bulkOperations, contacts } from '@/db/schema'
import { bulkTagFor, bulkUpdateFieldFor, restoreFromTrashFor, softDeleteFor, undoBulkOperationFor } from '@/features/bulk-ops/service'
import { runBulkOperation } from '@/features/bulk-ops/run'
import { createContactFor, listContacts, updateContactFor } from '@/features/contacts/service'
import { createTagFor, tagsOf } from '@/features/tags/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb, memberWithRole } from './helpers'

let ctx: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
})

async function contact(firstName: string, city?: string) {
  const r = await createContactFor(ctx, { firstName, address: city ? { city } : undefined })
  if (!r.ok) throw new Error(r.error)
  return r.data.id
}

/** Simulates an import: creates contacts inside a bulk operation. */
async function fakeImport(names: string[]) {
  return withUserDb(ctx.userId, tx =>
    runBulkOperation(tx, ctx, 'import', `Import di ${names.length} contatti`, async rec => {
      const ids: string[] = []
      for (const firstName of names) {
        const [row] = await tx.insert(contacts).values({ accountId: ctx.accountId, firstName, source: 'import' }).returning()
        rec.created('contact', row.id, row)
        ids.push(row.id)
      }
      return ids
    }),
  )
}

const live = async () => (await withUserDb(ctx.userId, tx => listContacts(tx, ctx.accountId, { page: 1, pageSize: 100 }))).rows

describe('undo', () => {
  test('undo bulk_update restores previous values', async () => {
    const a = await contact('Anna', 'Milano')
    const b = await contact('Bruno', 'Roma')
    const op = await bulkUpdateFieldFor(ctx, 'contact', [a, b], 'address.city', 'Torino')
    if (!op.ok) throw new Error(op.error)
    expect((await live()).map(r => r.address.city).sort()).toEqual(['Torino', 'Torino'])
    const r = await undoBulkOperationFor(ctx, op.data.operationId)
    expect(r).toMatchObject({ ok: true, data: { restored: 2, skipped: [] } })
    expect((await live()).map(r => r.address.city).sort()).toEqual(['Milano', 'Roma'])
  })

  test('undo skips rows modified after the operation', async () => {
    const { operationId, result: ids } = await fakeImport(['Uno', 'Due', 'Tre'])
    const editedId = ids[1]
    await updateContactFor(ctx, editedId, { firstName: 'Due modificato' })
    const r = await undoBulkOperationFor(ctx, operationId)
    expect(r).toEqual({ ok: true, data: { restored: 2, skipped: [{ entityId: editedId, reason: 'modified_after' }] } })
    expect((await live()).map(c => c.firstName)).toEqual(['Due modificato'])
  })

  test('undo refused after 30 days', async () => {
    const { operationId } = await fakeImport(['Uno'])
    await adminDb
      .update(bulkOperations)
      .set({ createdAt: sql`now() - interval '31 days'` })
      .where(eq(bulkOperations.id, operationId))
    expect(await undoBulkOperationFor(ctx, operationId)).toMatchObject({ ok: false, code: 'conflict' })
  })

  test('undo refused twice', async () => {
    const { operationId } = await fakeImport(['Uno'])
    expect(await undoBulkOperationFor(ctx, operationId)).toMatchObject({ ok: true })
    expect(await undoBulkOperationFor(ctx, operationId)).toMatchObject({ ok: false, code: 'conflict' })
  })

  test('undo of an operation of another account is not found', async () => {
    const { operationId } = await fakeImport(['Uno'])
    const other = await createTestUser()
    const otherCtx: ServiceCtx = { userId: other.userId, accountId: (await createTestAccount(other.userId)).accountId, role: grantFor('titolare') }
    expect(await undoBulkOperationFor(otherCtx, operationId)).toMatchObject({ ok: false, code: 'not_found' })
  })

  test('undo bulk tag removes only the links it added', async () => {
    const a = await contact('Anna')
    const b = await contact('Bruno')
    const tag = await createTagFor(ctx, { name: 'VIP', color: 'amber' })
    if (!tag.ok) throw new Error('tag')
    const op = await bulkTagFor(ctx, 'contact', [a, b], tag.data.id)
    if (!op.ok) throw new Error(op.error)
    await undoBulkOperationFor(ctx, op.data.operationId)
    expect(await withUserDb(ctx.userId, tx => tagsOf(tx, ctx.accountId, 'contact', a))).toEqual([])
  })
})

describe('trash', () => {
  test('soft deleted contact hidden from listContacts and restorable', async () => {
    const a = await contact('Anna')
    await softDeleteFor(ctx, 'contact', [a])
    expect(await live()).toEqual([])
    await restoreFromTrashFor(ctx, 'contact', [a])
    expect((await live()).map(r => r.id)).toEqual([a])
  })

  test('undo of a bulk delete restores the contacts', async () => {
    const a = await contact('Anna')
    const b = await contact('Bruno')
    const op = await softDeleteFor(ctx, 'contact', [a, b])
    if (!op.ok) throw new Error(op.error)
    await undoBulkOperationFor(ctx, op.data.operationId)
    expect((await live()).length).toBe(2)
  })

  test('purge_expired removes contacts deleted 31 days ago but not 29', async () => {
    const old = await contact('Vecchio')
    const recent = await contact('Recente')
    await adminDb
      .update(contacts)
      .set({ deletedAt: sql`now() - interval '31 days'` })
      .where(eq(contacts.id, old))
    await adminDb
      .update(contacts)
      .set({ deletedAt: sql`now() - interval '29 days'` })
      .where(eq(contacts.id, recent))
    await adminDb.execute(sql`select public.purge_expired()`)
    const left = await adminDb.select({ id: contacts.id }).from(contacts)
    expect(left.map(r => r.id)).toEqual([recent])
  })

  test('collaborator cannot soft delete more than one contact', async () => {
    const a = await contact('Anna')
    const b = await contact('Bruno')
    const c = await createTestUser()
    await memberWithRole(ctx.accountId, c.userId, 'collaboratore')
    const collab: ServiceCtx = { userId: c.userId, accountId: ctx.accountId, role: grantFor('collaboratore') }
    expect(await softDeleteFor(collab, 'contact', [a, b])).toMatchObject({ ok: false, code: 'forbidden' })
    expect(await softDeleteFor(collab, 'contact', [a])).toMatchObject({ ok: true })
  })
})
