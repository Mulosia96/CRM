import { grantFor } from '@/features/members/permissions'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { auditLog, contacts, listSubscriptions } from '@/db/schema'
import { undoBulkOperationFor } from '@/features/bulk-ops/service'
import { companiesOfContact, listCompanies } from '@/features/companies/service'
import { createContactFor, getContact, listContacts } from '@/features/contacts/service'
import { createUploadFor, previewImportFor, runImportFor } from '@/features/import/service'
import { createListFor } from '@/features/mailing-lists/service'
import { tagsOf } from '@/features/tags/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let ctx: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
})

const csv = (text: string) => new TextEncoder().encode(text)

async function upload(text: string, kind: 'contact' | 'company' = 'contact') {
  const r = await createUploadFor(ctx, { fileName: 'clienti.csv', kind, bytes: csv(text) })
  if (!r.ok) throw new Error(r.error)
  return r.data
}

const all = async () => (await withUserDb(ctx.userId, tx => listContacts(tx, ctx.accountId, { page: 1, pageSize: 2000 }))).rows

describe('preview', () => {
  test('counts valid rows, errors and duplicates already in the CRM', async () => {
    await createContactFor(ctx, { firstName: 'Mario', email: 'mario@gmail.com' })
    const up = await upload('Nome;Email\nMario;MARIO@gmail.com\nAnna;anna@\nLuca;luca@example.it\n')
    const p = await previewImportFor(ctx, up.uploadId, up.mapping)
    if (!p.ok) throw new Error(p.error)
    expect(p.data).toMatchObject({ validCount: 2, errorCount: 1, duplicateCount: 1 })
    expect(p.data.duplicates[0]).toMatchObject({ row: 2, matchedOn: 'email' })
  })

  test('an upload of another account is not found', async () => {
    const up = await upload('Nome\nAnna\n')
    const other = await createTestUser()
    const otherCtx: ServiceCtx = { userId: other.userId, accountId: (await createTestAccount(other.userId)).accountId, role: grantFor('titolare') }
    expect(await previewImportFor(otherCtx, up.uploadId, up.mapping)).toMatchObject({ ok: false, code: 'not_found' })
  })
})

describe('run', () => {
  test('strategy skip does not touch existing contacts', async () => {
    const existing = await createContactFor(ctx, { firstName: 'Mario', lastName: 'Rossi', email: 'mario@gmail.com' })
    if (!existing.ok) throw new Error('setup')
    const up = await upload('Nome;Cognome;Email\nMarione;Bianchi;mario@gmail.com\nAnna;Verdi;anna@example.it\n')
    const r = await runImportFor(ctx, up.uploadId, up.mapping, 'skip')
    expect(r).toMatchObject({ ok: true, data: { created: 1, updated: 0, skipped: 1 } })
    const mario = await withUserDb(ctx.userId, tx => getContact(tx, ctx.accountId, existing.data.id))
    expect(mario).toMatchObject({ firstName: 'Mario', lastName: 'Rossi' })
  })

  test('strategy update overwrites only mapped, non-empty fields', async () => {
    const existing = await createContactFor(ctx, { firstName: 'Mario', lastName: 'Rossi', email: 'mario@gmail.com', phone: '3451234567' })
    if (!existing.ok) throw new Error('setup')
    const up = await upload('Email;Cognome;Città\nmario@gmail.com;;Milano\n')
    const r = await runImportFor(ctx, up.uploadId, up.mapping, 'update')
    expect(r).toMatchObject({ ok: true, data: { created: 0, updated: 1 } })
    const mario = await withUserDb(ctx.userId, tx => getContact(tx, ctx.accountId, existing.data.id))
    expect(mario).toMatchObject({ firstName: 'Mario', lastName: 'Rossi', phone: '+393451234567', address: { city: 'Milano' } })
  })

  test('undo of an import removes the new contacts and restores the updated ones', async () => {
    const existing = await createContactFor(ctx, { firstName: 'Mario', email: 'mario@gmail.com' })
    if (!existing.ok) throw new Error('setup')
    const up = await upload('Nome;Email;Città\nMario;mario@gmail.com;Torino\nAnna;anna@example.it;Roma\n')
    const r = await runImportFor(ctx, up.uploadId, up.mapping, 'update')
    if (!r.ok) throw new Error(r.error)
    expect((await all()).length).toBe(2)
    await undoBulkOperationFor(ctx, r.data.operationId)
    const left = await all()
    expect(left.map(c => c.firstName)).toEqual(['Mario'])
    expect(left[0].address.city).toBeUndefined()
  })

  test('company column creates or reuses the company and links it as primary', async () => {
    const up = await upload('Nome;Azienda;P.IVA\nAnna;Rossi srl;IT01234567890\nLuca;ROSSI SRL;\n')
    const r = await runImportFor(ctx, up.uploadId, up.mapping, 'skip')
    if (!r.ok) throw new Error(r.error)
    const { rows } = await withUserDb(ctx.userId, tx => listCompanies(tx, ctx.accountId, { page: 1, pageSize: 10 }))
    expect(rows.map(c => c.name)).toEqual(['Rossi srl'])
    const people = await all()
    for (const p of people) {
      const links = await withUserDb(ctx.userId, tx => companiesOfContact(tx, ctx.accountId, p.id))
      expect(links).toEqual([expect.objectContaining({ name: 'Rossi srl', isPrimary: true })])
    }
  })

  test('tags are created once and attached', async () => {
    const up = await upload('Nome;Etichette\nAnna;VIP, Ceramica\nLuca;vip\n')
    const r = await runImportFor(ctx, up.uploadId, up.mapping, 'skip')
    if (!r.ok) throw new Error(r.error)
    const [luca] = (await all()).filter(p => p.firstName === 'Luca')
    expect((await withUserDb(ctx.userId, tx => tagsOf(tx, ctx.accountId, 'contact', luca.id))).map(t => t.name)).toEqual(['VIP'])
  })

  test('imported contacts have source import and the import is in the audit log', async () => {
    const up = await upload('Nome\nAnna\n')
    await runImportFor(ctx, up.uploadId, up.mapping, 'skip')
    const [row] = await adminDb.select().from(contacts).where(eq(contacts.accountId, ctx.accountId))
    expect(row.source).toBe('import')
    const audits = await adminDb.select().from(auditLog).where(eq(auditLog.accountId, ctx.accountId))
    expect(audits.map(a => a.action)).toContain('import')
  })

  test('the windows-1252 fixture imports with accents intact', async () => {
    const bytes = new Uint8Array(readFileSync(path.join(process.cwd(), 'tests', 'fixtures', 'excel-it-1252.csv')))
    const up = await createUploadFor(ctx, { fileName: 'excel-it-1252.csv', kind: 'contact', bytes })
    if (!up.ok) throw new Error(up.error)
    const r = await runImportFor(ctx, up.data.uploadId, up.data.mapping, 'skip')
    if (!r.ok) throw new Error(r.error)
    const names = (await all()).map(p => `${p.firstName} ${p.address.city ?? ''}`)
    expect(names).toContain('Niccolò Città di Castello')
  })

  test('1.000 rows import in under 10 seconds', async () => {
    const lines = ['Nome;Cognome;Email;Telefono;Etichette']
    for (let i = 0; i < 1000; i++) lines.push(`Nome${i};Cognome${i};persona${i}@example.it;34${String(10000000 + i)};Import`)
    const up = await upload(lines.join('\n'))
    const started = performance.now()
    const r = await runImportFor(ctx, up.uploadId, up.mapping, 'skip')
    const elapsed = performance.now() - started
    expect(r).toMatchObject({ ok: true, data: { created: 1000 } })
    expect(elapsed).toBeLessThan(10_000)
  }, 60_000)
})

describe('mailing list chosen for the import', () => {
  test('people with the consent from the file enter the list; the others are skipped', async () => {
    const r0 = await createListFor(ctx, { name: 'Newsletter' })
    if (!r0.ok) throw new Error(r0.error)
    const up = await upload('Nome;Email;Consenso email\nAnna;anna@example.it;sì\nBruno;bruno@example.it;no\n')
    const r = await runImportFor(ctx, up.uploadId, up.mapping, 'skip', undefined, r0.data.id)
    if (!r.ok) throw new Error(r.error)
    const people = await all()
    const anna = people.find(p => p.firstName === 'Anna')!
    const bruno = people.find(p => p.firstName === 'Bruno')!
    const subs = await adminDb.select().from(listSubscriptions).where(eq(listSubscriptions.listId, r0.data.id))
    expect(subs.map(s => s.contactId)).toEqual([anna.id])
    expect(subs[0]).toMatchObject({ status: 'subscribed', source: 'import' })
    expect(bruno).toBeDefined()
  })
})
