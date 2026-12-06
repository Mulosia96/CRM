import { grantFor } from '@/features/members/permissions'
import { beforeEach, describe, expect, test } from 'vitest'
import { eq, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { auditLog, consents, erasureLog, loyaltyCards, loyaltyLedger, orders } from '@/db/schema'
import { runBulkOperation } from '@/features/bulk-ops/run'
import { undoBulkOperationFor } from '@/features/bulk-ops/service'
import { linkContactCompanyFor, createCompanyFor } from '@/features/companies/service'
import { mergeContactsFor } from '@/features/contacts/merge'
import { createContactFor, listContacts } from '@/features/contacts/service'
import { currentConsents, recordConsentFor } from '@/features/gdpr/consents'
import { erasePersonFor } from '@/features/gdpr/erase'
import { enrollFor } from '@/features/loyalty/service'
import { listOrders } from '@/features/orders/service'
import { placeOrderFor } from '@/features/orders/with-loyalty'
import { exportPersonFor } from '@/features/gdpr/person-export'
import { createUploadFor, runImportFor } from '@/features/import/service'
import { compileFilter } from '@/features/segments/compile'
import { createTagFor, setEntityTagsFor } from '@/features/tags/service'
import { addNoteFor } from '@/features/timeline/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb, memberWithRole, testVat } from './helpers'

let ctx: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
})

async function person(firstName = 'Mario', email = 'mario.rossi@example.it') {
  const r = await createContactFor(ctx, { firstName, lastName: 'Rossi', email, phone: '3451234567', force: true })
  if (!r.ok) throw new Error(r.error)
  return r.data.id
}

const NOTICE = 'Informativa privacy v1'

describe('consents', () => {
  test('latest consent row wins', async () => {
    const id = await person()
    await recordConsentFor(ctx, id, 'email_marketing', 'granted', 'Raccolto di persona', NOTICE)
    await recordConsentFor(ctx, id, 'email_marketing', 'revoked', 'Richiesta del cliente', NOTICE)
    const c = await withUserDb(ctx.userId, tx => currentConsents(tx, ctx.accountId, id))
    expect(c.email_marketing.status).toBe('revoked')
    expect(c.loyalty_profiling.status).toBe('unknown')
  })

  test('consents cannot be updated or deleted by members', async () => {
    const id = await person()
    await recordConsentFor(ctx, id, 'email_marketing', 'granted', 'Raccolto di persona', NOTICE)
    await withUserDb(ctx.userId, tx => tx.update(consents).set({ status: 'revoked' })).catch(() => undefined)
    await withUserDb(ctx.userId, tx => tx.delete(consents)).catch(() => undefined)
    const rows = await adminDb.select().from(consents)
    expect(rows).toEqual([expect.objectContaining({ status: 'granted' })])
  })

  test('filter consent.email_marketing eq unknown finds people with no consent rows', async () => {
    const a = await person('Anna', 'anna@example.it')
    await person('Bruno', 'bruno@example.it')
    await recordConsentFor(ctx, a, 'email_marketing', 'granted', 'Modulo', NOTICE)
    const names = async (value: string) => {
      const where = compileFilter(
        { match: 'all', conditions: [{ field: 'consent.email_marketing', op: 'eq', value }] },
        { objectType: 'contact', accountId: ctx.accountId, defs: [] },
      )
      const { rows } = await withUserDb(ctx.userId, tx => listContacts(tx, ctx.accountId, { page: 1, pageSize: 10, where }))
      return rows.map(r => r.firstName)
    }
    expect(await names('unknown')).toEqual(['Bruno'])
    expect(await names('granted')).toEqual(['Anna'])
  })

  test('merge moves consents to the kept contact and undo moves them back', async () => {
    const keep = await person('Mario', 'mario@example.it')
    const other = await person('Mario', 'mario2@example.it')
    await recordConsentFor(ctx, other, 'email_marketing', 'granted', 'Modulo', NOTICE)
    const m = await mergeContactsFor(ctx, keep, other)
    if (!m.ok) throw new Error(m.error)
    expect((await withUserDb(ctx.userId, tx => currentConsents(tx, ctx.accountId, keep))).email_marketing.status).toBe('granted')
    await undoBulkOperationFor(ctx, m.data.operationId)
    expect((await withUserDb(ctx.userId, tx => currentConsents(tx, ctx.accountId, keep))).email_marketing.status).toBe('unknown')
    expect((await withUserDb(ctx.userId, tx => currentConsents(tx, ctx.accountId, other))).email_marketing.status).toBe('granted')
  })
})

describe('right to be forgotten', () => {
  test('erasePerson leaves no row mentioning the contact', async () => {
    const id = await person()
    const tag = await createTagFor(ctx, { name: 'VIP', color: 'amber' })
    const company = await createCompanyFor(ctx, { name: 'Rossi srl', vatNumber: testVat(6) })
    if (!tag.ok || !company.ok) throw new Error('setup')
    await setEntityTagsFor(ctx, 'contact', id, [tag.data.id])
    await linkContactCompanyFor(ctx, id, company.data.id, null, true)
    await addNoteFor(ctx, 'contact', id, 'Nota privata su Mario')
    await recordConsentFor(ctx, id, 'email_marketing', 'granted', 'Modulo', NOTICE)
    await withUserDb(ctx.userId, tx =>
      runBulkOperation(tx, ctx, 'bulk_update', 'test', async rec => rec.updated('contact', id, { firstName: 'Mario' }, { firstName: 'Mario' })),
    )

    expect(await erasePersonFor(ctx, id)).toEqual({ ok: true, data: null })

    for (const table of ['contacts', 'timeline_events', 'entity_tags', 'consents', 'contact_companies', 'bulk_operation_items']) {
      const column = table === 'contacts' ? 'id' : table === 'consents' || table === 'contact_companies' ? 'contact_id' : 'entity_id'
      const rows = await adminDb.execute(sql.raw(`select 1 from public.${table} where ${column} = '${id}'`))
      expect([...rows], table).toEqual([])
    }
    const audit = JSON.stringify(await adminDb.select().from(auditLog).where(eq(auditLog.action, 'erase_person')))
    const erased = JSON.stringify(await adminDb.select().from(erasureLog))
    for (const pii of ['Mario', 'Rossi', 'mario.rossi@example.it', '3451234567', id]) {
      expect(audit).not.toContain(pii)
      expect(erased).not.toContain(pii)
    }
    expect(JSON.parse(erased)).toHaveLength(1)
  })

  test('collaborator cannot erase', async () => {
    const id = await person()
    const c = await createTestUser()
    await memberWithRole(ctx.accountId, c.userId, 'collaboratore')
    expect(await erasePersonFor({ userId: c.userId, accountId: ctx.accountId, role: grantFor('collaboratore') }, id)).toMatchObject({
      ok: false,
      code: 'forbidden',
    })
  })
})

test('exportPerson includes consents and timeline', async () => {
  const id = await person()
  await addNoteFor(ctx, 'contact', id, 'Preferisce la margherita')
  await recordConsentFor(ctx, id, 'email_marketing', 'granted', 'Modulo', NOTICE)
  const r = await exportPersonFor(ctx, id)
  if (!r.ok) throw new Error(r.error)
  const data = JSON.parse(r.data.json)
  expect(data.persona).toMatchObject({ nome: 'Mario', email: 'mario.rossi@example.it' })
  expect(data.consensi).toEqual([expect.objectContaining({ scopo: 'email_marketing', stato: 'granted', informativa: NOTICE })])
  expect(data.cronologia.some((e: { dettagli: { text?: string } }) => e.dettagli.text === 'Preferisce la margherita')).toBe(true)
  expect(r.data.filename).toMatch(/^dati-persona-.*\.json$/)
})

describe('collecting consent', () => {
  test('a new contact can be created with the email consent', async () => {
    const r = await createContactFor(ctx, { firstName: 'Anna', consentEmail: { source: 'Raccolto di persona' } })
    if (!r.ok) throw new Error(r.error)
    const c = await withUserDb(ctx.userId, tx => currentConsents(tx, ctx.accountId, r.data.id))
    expect(c.email_marketing).toMatchObject({ status: 'granted', source: 'Raccolto di persona' })
  })

  test('an import column "Consenso email" records the consent for rows with sì', async () => {
    const up = await createUploadFor(ctx, {
      fileName: 'lista.csv',
      kind: 'contact',
      bytes: new TextEncoder().encode('Nome;Consenso email\nAnna;sì\nLuca;no\n'),
    })
    if (!up.ok) throw new Error(up.error)
    expect(up.data.mapping['Consenso email']).toBe('consent_email')
    const r = await runImportFor(ctx, up.data.uploadId, up.data.mapping, 'skip')
    if (!r.ok) throw new Error(r.error)
    const { rows } = await withUserDb(ctx.userId, tx => listContacts(tx, ctx.accountId, { page: 1, pageSize: 10 }))
    const status = async (name: string) =>
      (await withUserDb(ctx.userId, tx => currentConsents(tx, ctx.accountId, rows.find(x => x.firstName === name)!.id))).email_marketing.status
    expect(await status('Anna')).toBe('granted')
    expect(await status('Luca')).toBe('unknown')
  })
})

describe('orders and points of an erased person', () => {
  test('erasing a person keeps their orders anonymous and the month total unchanged', async () => {
    const id = await person()
    await enrollFor(ctx, id, 'Raccolto di persona')
    const placed = await placeOrderFor(ctx, { contactId: id, channel: 'banco', totalCents: 2500, status: 'completed', notes: 'Citofono Rossi, scala B' })
    if (!placed.ok) throw new Error(placed.error)
    const monthTotal = () => withUserDb(ctx.userId, tx => listOrders(tx, ctx.accountId, { from: new Date(Date.now() - 86_400_000), page: 1, pageSize: 10 }))
    expect((await monthTotal()).sumCents).toBe(2500)

    expect(await erasePersonFor(ctx, id)).toMatchObject({ ok: true })

    const [o] = await adminDb.select().from(orders).where(eq(orders.id, placed.data.id))
    expect(o).toMatchObject({ contactId: null, notes: null, totalCents: 2500, status: 'completed' })
    expect((await monthTotal()).sumCents).toBe(2500)
    expect(await adminDb.select().from(loyaltyCards).where(eq(loyaltyCards.contactId, id))).toHaveLength(0)
    expect(await adminDb.select().from(loyaltyLedger).where(eq(loyaltyLedger.contactId, id))).toHaveLength(0)
  })

  test('exportPerson includes orders and points', async () => {
    const id = await person()
    await enrollFor(ctx, id, 'Raccolto di persona')
    await placeOrderFor(ctx, { contactId: id, channel: 'banco', totalCents: 1200, status: 'completed' })
    const r = await exportPersonFor(ctx, id)
    if (!r.ok) throw new Error(r.error)
    const data = JSON.parse(r.data.json)
    expect(data.ordini).toMatchObject([{ totale: '12,00\u00a0\u20ac', stato: 'completed', canale: 'banco' }])
    expect(data.punti).toMatchObject({ iscritto: true, saldo: 12, movimenti: [{ punti: 12, tipo: 'earn' }] })
  })
})
