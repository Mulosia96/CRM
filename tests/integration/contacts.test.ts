import { grantFor } from '@/features/members/permissions'
import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { contacts } from '@/db/schema'
import { createCompanyFor, linkContactCompanyFor } from '@/features/companies/service'
import { createContactFor, listContacts, updateContactFor } from '@/features/contacts/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb, testVat } from './helpers'

let ctx: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  const { accountId } = await createTestAccount(u.userId)
  ctx = { userId: u.userId, accountId, role: grantFor('titolare') }
})

async function mario() {
  const r = await createContactFor(ctx, { firstName: 'Mario', lastName: 'Rossi', email: 'mario@gmail.com', phone: '+393451234567' })
  if (!r.ok) throw new Error(r.error)
  return r.data.id
}

describe('duplicates', () => {
  test('duplicate by email ignores case and spaces', async () => {
    await mario()
    const r = await createContactFor(ctx, { firstName: 'M', email: ' Mario@Gmail.com ' })
    expect(r).toMatchObject({ ok: false, code: 'conflict' })
    if (!r.ok) expect(r.data).toEqual([expect.objectContaining({ firstName: 'Mario', matchedOn: 'email' })])
  })

  test('duplicate by phone across formats', async () => {
    await mario()
    expect(await createContactFor(ctx, { firstName: 'Luigi', phone: '345 123 4567' })).toMatchObject({ ok: false, code: 'conflict' })
  })

  test('force creates despite duplicates', async () => {
    await mario()
    expect(await createContactFor(ctx, { firstName: 'Mario', email: 'mario@gmail.com', force: true })).toMatchObject({ ok: true })
  })

  test('deleted contacts are not reported as duplicates', async () => {
    const id = await mario()
    await adminDb.update(contacts).set({ deletedAt: new Date() }).where(eq(contacts.id, id))
    expect(await createContactFor(ctx, { firstName: 'Mario', email: 'mario@gmail.com' })).toMatchObject({ ok: true })
  })

  test('update ignores the contact itself', async () => {
    const id = await mario()
    expect(await updateContactFor(ctx, id, { firstName: 'Mario', lastName: 'Bianchi', email: 'mario@gmail.com' })).toMatchObject({ ok: true })
  })
})

test('email and phone are stored normalized', async () => {
  const r = await createContactFor(ctx, { firstName: 'Anna', email: ' Anna@Example.IT', phone: '0039 333 1112222' })
  if (!r.ok) throw new Error(r.error)
  const [row] = await adminDb.select().from(contacts).where(eq(contacts.id, r.data.id))
  expect(row).toMatchObject({ email: 'anna@example.it', phone: '+393331112222', source: 'manual', createdBy: ctx.userId })
})

test('invalid email is rejected', async () => {
  expect(await createContactFor(ctx, { firstName: 'X', email: 'non-una-email' })).toMatchObject({ ok: false, code: 'invalid' })
})

test('a contact can have only one primary company', async () => {
  const id = await mario()
  const a = await createCompanyFor(ctx, { name: 'Rossi srl', vatNumber: testVat(10) })
  const b = await createCompanyFor(ctx, { name: 'Bianchi spa', vatNumber: testVat(11) })
  if (!a.ok || !b.ok) throw new Error('company')
  await linkContactCompanyFor(ctx, id, a.data.id, 'titolare', true)
  await linkContactCompanyFor(ctx, id, b.data.id, null, true)
  const links = await withUserDb(ctx.userId, tx => tx.query.contactCompanies.findMany({ where: (l, { eq }) => eq(l.contactId, id) }))
  expect(links.filter(l => l.isPrimary).map(l => l.companyId)).toEqual([b.data.id])
})

test('listContacts finds by partial name via q', async () => {
  await mario()
  await createContactFor(ctx, { firstName: 'Anna', lastName: 'Verdi' })
  const { rows, total } = await withUserDb(ctx.userId, tx => listContacts(tx, ctx.accountId, { q: 'ross', page: 1, pageSize: 50 }))
  expect(total).toBe(1)
  expect(rows[0]).toMatchObject({ firstName: 'Mario', lastName: 'Rossi' })
})

test('listContacts never returns other accounts rows', async () => {
  await mario()
  const other = await createTestUser()
  const { accountId: otherAccount } = await createTestAccount(other.userId)
  const { total } = await withUserDb(ctx.userId, tx => listContacts(tx, otherAccount, { page: 1, pageSize: 50 }))
  expect(total).toBe(0)
})
