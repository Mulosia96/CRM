import { grantFor } from '@/features/members/permissions'
import { beforeEach, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { contacts } from '@/db/schema'
import { createContactFor, updateContactFor } from '@/features/contacts/service'
import { createCustomFieldFor, deleteCustomFieldFor } from '@/features/custom-fields/service'
import { createTagFor, setEntityTagsFor, tagsOf } from '@/features/tags/service'
import { withUserDb } from '@/db/client'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let ctx: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
})

async function newContact() {
  const r = await createContactFor(ctx, { firstName: 'Mario' })
  if (!r.ok) throw new Error(r.error)
  return r.data.id
}

test('tags with the same name apart from case are refused', async () => {
  expect(await createTagFor(ctx, { name: 'VIP', color: 'amber' })).toMatchObject({ ok: true })
  expect(await createTagFor(ctx, { name: 'vip', color: 'red' })).toMatchObject({ ok: false, code: 'conflict' })
})

test('setEntityTags with a tag of another account fails', async () => {
  const other = await createTestUser()
  const otherCtx: ServiceCtx = { userId: other.userId, accountId: (await createTestAccount(other.userId)).accountId, role: grantFor('titolare') }
  const foreignTag = await createTagFor(otherCtx, { name: 'Estranea', color: 'red' })
  if (!foreignTag.ok) throw new Error('tag')
  const id = await newContact()
  expect(await setEntityTagsFor(ctx, 'contact', id, [foreignTag.data.id])).toMatchObject({ ok: false, code: 'not_found' })
})

test('setEntityTags replaces the tags of a contact', async () => {
  const a = await createTagFor(ctx, { name: 'VIP', color: 'amber' })
  const b = await createTagFor(ctx, { name: 'Fornitore', color: 'blue' })
  if (!a.ok || !b.ok) throw new Error('tag')
  const id = await newContact()
  await setEntityTagsFor(ctx, 'contact', id, [a.data.id, b.data.id])
  await setEntityTagsFor(ctx, 'contact', id, [b.data.id])
  const tags = await withUserDb(ctx.userId, tx => tagsOf(tx, ctx.accountId, 'contact', id))
  expect(tags.map(t => t.name)).toEqual(['Fornitore'])
})

test('custom values are validated on save', async () => {
  await createCustomFieldFor(ctx, { objectType: 'contact', label: 'Canale', type: 'select', options: ['Banco', 'Sito'] })
  const id = await newContact()
  expect(await updateContactFor(ctx, id, { firstName: 'Mario', custom: { canale: 'Fax' } })).toMatchObject({ ok: false, code: 'invalid' })
  expect(await updateContactFor(ctx, id, { firstName: 'Mario', custom: { canale: 'Sito' } })).toMatchObject({ ok: true })
  const [row] = await adminDb.select().from(contacts).where(eq(contacts.id, id))
  expect(row.custom).toEqual({ canale: 'Sito' })
})

test('deleting a custom field removes its values', async () => {
  const f = await createCustomFieldFor(ctx, { objectType: 'contact', label: 'Canale', type: 'text', options: [] })
  if (!f.ok) throw new Error('field')
  const id = await newContact()
  await updateContactFor(ctx, id, { firstName: 'Mario', custom: { canale: 'Banco' } })
  await deleteCustomFieldFor(ctx, f.data.id)
  const [row] = await adminDb.select().from(contacts).where(eq(contacts.id, id))
  expect(row.custom).toEqual({})
})

test('collaborator cannot create custom fields', async () => {
  expect(
    await createCustomFieldFor({ ...ctx, role: grantFor('collaboratore') }, { objectType: 'contact', label: 'X', type: 'text', options: [] }),
  ).toMatchObject({
    ok: false,
    code: 'forbidden',
  })
})
