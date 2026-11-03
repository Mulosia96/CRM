import { grantFor } from '@/features/members/permissions'
// Regression tests for the findings of the final whole-branch review of stage 1.
import { beforeEach, describe, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { bulkOperationItems, contacts } from '@/db/schema'
import { emptyFromTrashFor, undoBulkOperationFor } from '@/features/bulk-ops/service'
import { companiesOfContact, linkContactCompanyFor, listCompanies } from '@/features/companies/service'
import { mergeContactsFor } from '@/features/contacts/merge'
import { createContactFor, getContact, listContacts } from '@/features/contacts/service'
import { createCustomFieldFor, deleteCustomFieldFor } from '@/features/custom-fields/service'
import { currentConsents, recordConsentFor } from '@/features/gdpr/consents'
import { erasePersonFor } from '@/features/gdpr/erase'
import { homeStats } from '@/features/home/stats'
import { createUploadFor, runImportFor } from '@/features/import/service'
import { countSegment, saveSegmentFor } from '@/features/segments/service'
import { createTagFor, deleteTagFor, setEntityTagsFor, tagsOf } from '@/features/tags/service'
import { addNoteFor, listTimeline } from '@/features/timeline/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb, memberWithRole } from './helpers'

let ctx: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
})

async function importCsv(text: string, strategy: 'skip' | 'update' | 'create' = 'skip') {
  const up = await createUploadFor(ctx, { fileName: 'lista.csv', kind: 'contact', bytes: new TextEncoder().encode(text) })
  if (!up.ok) throw new Error(up.error)
  const r = await runImportFor(ctx, up.data.uploadId, up.data.mapping, strategy)
  if (!r.ok) throw new Error(r.error)
  return r.data
}

const people = async () => (await withUserDb(ctx.userId, tx => listContacts(tx, ctx.accountId, { page: 1, pageSize: 100 }))).rows
const byName = async (name: string) => (await people()).find(p => p.firstName === name)!

describe('#1 undoing an import keeps work done afterwards', () => {
  test('a note, a consent, a manual tag and a manual link added later survive the undo', async () => {
    const op = await importCsv('Nome;Azienda;Etichette\nAnna;Rossi srl;Import\nLuca;;Import\n')
    const anna = await byName('Anna')
    await addNoteFor(ctx, 'contact', anna.id, 'Telefonata importante')
    await recordConsentFor(ctx, anna.id, 'email_marketing', 'revoked', 'Richiesta del cliente')
    const vip = await createTagFor(ctx, { name: 'VIP', color: 'amber' })
    if (!vip.ok) throw new Error('tag')
    const current = (await withUserDb(ctx.userId, tx => tagsOf(tx, ctx.accountId, 'contact', anna.id))).map(t => t.id)
    await setEntityTagsFor(ctx, 'contact', anna.id, [...current, vip.data.id])

    const r = await undoBulkOperationFor(ctx, op.operationId)
    if (!r.ok) throw new Error(r.error)
    expect(r.data.skipped).toEqual(expect.arrayContaining([expect.objectContaining({ entityId: anna.id, reason: 'modified_after' })]))

    expect((await people()).map(p => p.firstName)).toEqual(['Anna'])
    const notes = (await withUserDb(ctx.userId, tx => listTimeline(tx, ctx.accountId, 'contact', anna.id))).items
    expect(notes.some(n => n.kind === 'note' && n.data.text === 'Telefonata importante')).toBe(true)
    expect((await withUserDb(ctx.userId, tx => currentConsents(tx, ctx.accountId, anna.id))).email_marketing.status).toBe('revoked')
    // The skipped person keeps everything the import gave it, too.
    expect((await withUserDb(ctx.userId, tx => tagsOf(tx, ctx.accountId, 'contact', anna.id))).map(t => t.name).sort()).toEqual(['Import', 'VIP'])
    expect((await withUserDb(ctx.userId, tx => companiesOfContact(tx, ctx.accountId, anna.id))).map(c => c.name)).toEqual(['Rossi srl'])
  })

  test('a company created by the import and later linked by hand is not deleted', async () => {
    const op = await importCsv('Nome;Azienda\nAnna;Rossi srl\n')
    const existing = await createContactFor(ctx, { firstName: 'Mario' })
    if (!existing.ok) throw new Error('setup')
    const [company] = (await withUserDb(ctx.userId, tx => listCompanies(tx, ctx.accountId, { page: 1, pageSize: 10 }))).rows
    await linkContactCompanyFor(ctx, existing.data.id, company.id, 'cliente', true)
    await undoBulkOperationFor(ctx, op.operationId)
    const left = (await withUserDb(ctx.userId, tx => listCompanies(tx, ctx.accountId, { page: 1, pageSize: 10 }))).rows
    expect(left.map(c => c.name)).toEqual(['Rossi srl'])
    expect((await withUserDb(ctx.userId, tx => companiesOfContact(tx, ctx.accountId, existing.data.id))).length).toBe(1)
  })
})

test('#2 deleting a custom field used by a segment does not break the home page', async () => {
  const f = await createCustomFieldFor(ctx, { objectType: 'contact', label: 'Canale', type: 'text', options: [] })
  if (!f.ok) throw new Error('field')
  const seg = await saveSegmentFor(ctx, {
    name: 'Dal sito',
    objectType: 'contact',
    kind: 'dynamic',
    definition: { match: 'all', conditions: [{ field: 'custom.canale', op: 'eq', value: 'Sito' }] },
  })
  if (!seg.ok) throw new Error('segment')
  await deleteCustomFieldFor(ctx, f.data.id)
  expect(await withUserDb(ctx.userId, tx => countSegment(tx, ctx.accountId, seg.data.id))).toBeNull()
  const stats = await withUserDb(ctx.userId, tx => homeStats(tx, ctx.accountId, ctx.role, '30g'))
  expect(stats.segments).toEqual([expect.objectContaining({ name: 'Dal sito', count: null })])
})

test('#4 undoing a merge after the duplicate was emptied from the trash keeps the kept history', async () => {
  const keep = await createContactFor(ctx, { firstName: 'Mario', email: 'mario@example.it' })
  const dup = await createContactFor(ctx, { firstName: 'Mario', email: 'mario@example.it', force: true })
  if (!keep.ok || !dup.ok) throw new Error('setup')
  await addNoteFor(ctx, 'contact', dup.data.id, 'Nota del doppione')
  await recordConsentFor(ctx, dup.data.id, 'email_marketing', 'granted', 'Modulo')
  const m = await mergeContactsFor(ctx, keep.data.id, dup.data.id)
  if (!m.ok) throw new Error(m.error)
  await emptyFromTrashFor(ctx, 'contact', [dup.data.id])
  const r = await undoBulkOperationFor(ctx, m.data.operationId)
  expect(r).toMatchObject({ ok: true })
  const notes = (await withUserDb(ctx.userId, tx => listTimeline(tx, ctx.accountId, 'contact', keep.data.id))).items
  expect(notes.some(n => n.kind === 'note' && n.data.text === 'Nota del doppione')).toBe(true)
  expect((await withUserDb(ctx.userId, tx => currentConsents(tx, ctx.accountId, keep.data.id))).email_marketing.status).toBe('granted')
})

test('#5 undo of an update import where two rows hit the same contact restores it', async () => {
  const existing = await createContactFor(ctx, { firstName: 'Mario', email: 'mario@example.it', phone: '3451234567', address: { city: 'Roma' } })
  if (!existing.ok) throw new Error('setup')
  const op = await importCsv('Email;Telefono;Città\nmario@example.it;;Milano\n;345 123 4567;Torino\n', 'update')
  const r = await undoBulkOperationFor(ctx, op.operationId)
  expect(r).toMatchObject({ ok: true, data: { skipped: [] } })
  expect((await withUserDb(ctx.userId, tx => getContact(tx, ctx.accountId, existing.data.id)))?.address.city).toBe('Roma')
})

test('#6 erasing a person also erases the duplicates merged into it', async () => {
  const keep = await createContactFor(ctx, { firstName: 'Mario', email: 'mario@example.it' })
  const dup = await createContactFor(ctx, { firstName: 'Mario Bis', email: 'mario@example.it', force: true })
  if (!keep.ok || !dup.ok) throw new Error('setup')
  await mergeContactsFor(ctx, keep.data.id, dup.data.id)
  expect(await erasePersonFor(ctx, keep.data.id)).toMatchObject({ ok: true })
  expect(await adminDb.select().from(contacts).where(eq(contacts.accountId, ctx.accountId))).toEqual([])
  const leftovers = await adminDb.select().from(bulkOperationItems).where(eq(bulkOperationItems.accountId, ctx.accountId))
  expect(JSON.stringify(leftovers)).not.toContain('Mario Bis')
})

test('#7 an import does not re-grant a consent the person revoked', async () => {
  const existing = await createContactFor(ctx, { firstName: 'Anna', email: 'anna@example.it' })
  if (!existing.ok) throw new Error('setup')
  await recordConsentFor(ctx, existing.data.id, 'email_marketing', 'revoked', 'Richiesta della cliente')
  await importCsv('Email;Consenso email\nanna@example.it;sì\n', 'update')
  expect((await withUserDb(ctx.userId, tx => currentConsents(tx, ctx.accountId, existing.data.id))).email_marketing.status).toBe('revoked')
})

describe('tags (re-graded): collaborators cannot wipe tags; entities must belong to the account', () => {
  test('a collaborator cannot delete a tag', async () => {
    const t = await createTagFor(ctx, { name: 'VIP', color: 'amber' })
    if (!t.ok) throw new Error('tag')
    const c = await createTestUser()
    await memberWithRole(ctx.accountId, c.userId, 'collaboratore')
    expect(await deleteTagFor({ userId: c.userId, accountId: ctx.accountId, role: grantFor('collaboratore') }, t.data.id)).toMatchObject({
      ok: false,
      code: 'forbidden',
    })
  })

  test('tagging an id that is not a contact of the account is refused', async () => {
    const t = await createTagFor(ctx, { name: 'VIP', color: 'amber' })
    if (!t.ok) throw new Error('tag')
    const other = await createTestUser()
    const otherCtx: ServiceCtx = { userId: other.userId, accountId: (await createTestAccount(other.userId)).accountId, role: grantFor('titolare') }
    const foreign = await createContactFor(otherCtx, { firstName: 'Estraneo' })
    if (!foreign.ok) throw new Error('setup')
    expect(await setEntityTagsFor(ctx, 'contact', foreign.data.id, [t.data.id])).toMatchObject({ ok: false, code: 'not_found' })
  })
})

// keep imports used
void and
