import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { aiUsage, contactCompanies, contacts } from '@/db/schema'
import { undoBulkOperationFor } from '@/features/bulk-ops/service'
import { applyFillFor, proposeFillFor, readCardFor, saveCardFor, tidyListFor, tidyRowsFor } from '@/features/ai/tasks/contacts'
import { findDuplicatesFor } from '@/features/ai/tasks/duplicates'
import { createContactFor } from '@/features/contacts/service'
import { grantFor } from '@/features/members/permissions'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let ctx: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
})

const used = async () => (await adminDb.select().from(aiUsage).where(eq(aiUsage.accountId, ctx.accountId))).filter(r => r.status === 'done').reduce((t, r) => t + r.credits, 0)
const contact = async (input: Parameters<typeof createContactFor>[1]) => {
  const r = await createContactFor(ctx, { ...input, force: true })
  if (!r.ok) throw new Error(r.error)
  return r.data.id
}

describe('sistema un elenco', () => {
  test('il testo diventa un caricamento per l’anteprima dell’import, senza creare contatti', async () => {
    const r = await tidyListFor(ctx, 'Mario Rossi 345 1234567 mario@example.com\nGiulia Bianchi, Milano')
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const rows = await tidyRowsFor(ctx, r.data.uploadId)
    expect(rows.ok && rows.data.rows.length).toBeGreaterThan(0)
    expect(await adminDb.select().from(contacts)).toHaveLength(0)
    expect(await used()).toBe(1)
  })

  test('troppe righe: nessun credito usato', async () => {
    const r = await tidyListFor(ctx, Array.from({ length: 501 }, (_, i) => `Persona ${i}`).join('\n'))
    expect(r.ok).toBe(false)
    expect(await adminDb.select().from(aiUsage)).toHaveLength(0)
  })
})

describe('completa i contatti', () => {
  test('proposta, salvataggio e annullamento', async () => {
    const id = await contact({ firstName: 'mario', lastName: 'ROSSI', address: { city: 'milano' } })
    const p = await proposeFillFor(ctx, [id])
    expect(p.ok).toBe(true)
    if (!p.ok) return
    expect(p.data).toHaveLength(1)
    const values = Object.fromEntries(p.data[0].changes.map(c => [c.field, c.after]))
    expect(values).toMatchObject({ firstName: 'Mario', lastName: 'Rossi', city: 'Milano', province: 'MI' })
    // Nothing changes until the user saves.
    expect((await adminDb.select().from(contacts).where(eq(contacts.id, id)))[0].firstName).toBe('mario')

    const a = await applyFillFor(ctx, [{ id, values }])
    expect(a.ok).toBe(true)
    if (!a.ok) return
    const [after] = await adminDb.select().from(contacts).where(eq(contacts.id, id))
    expect(after).toMatchObject({ firstName: 'Mario', lastName: 'Rossi' })
    expect(after.address).toMatchObject({ city: 'Milano', province: 'MI' })

    expect((await undoBulkOperationFor(ctx, a.data.operationId)).ok).toBe(true)
    const [back] = await adminDb.select().from(contacts).where(eq(contacts.id, id))
    expect(back).toMatchObject({ firstName: 'mario', lastName: 'ROSSI' })
  })

  test('un valore non valido non si salva', async () => {
    const id = await contact({ firstName: 'Anna' })
    const r = await applyFillFor(ctx, [{ id, values: { zip: 'abc' } }])
    expect(r).toMatchObject({ ok: false, code: 'invalid' })
  })

  test('chi non può modificare i contatti non chiede proposte', async () => {
    const id = await contact({ firstName: 'Anna' })
    const r = await proposeFillFor({ ...ctx, role: grantFor('sola_lettura') }, [id])
    expect(r).toMatchObject({ ok: false, code: 'forbidden' })
  })
})

describe('biglietto da visita', () => {
  const photo = { type: 'image/jpeg', bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]) }

  test('la foto diventa una proposta; il salvataggio crea persona e azienda', async () => {
    const r = await readCardFor(ctx, photo)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data).toMatchObject({ first_name: 'Laura', province: 'RC' })
    expect(await adminDb.select().from(contacts)).toHaveLength(0)

    const s = await saveCardFor(ctx, {
      contact: { firstName: r.data.first_name, lastName: r.data.last_name, email: r.data.email, phone: r.data.phone, address: { city: r.data.city } },
      company: { name: r.data.company, role: r.data.job_title, website: r.data.website, vat: r.data.vat },
    })
    expect(s.ok).toBe(true)
    if (!s.ok) return
    const [c] = await adminDb.select().from(contacts).where(eq(contacts.id, s.data.id))
    expect(c).toMatchObject({ firstName: 'Laura', source: 'ai' })
    const links = await adminDb.select().from(contactCompanies).where(eq(contactCompanies.contactId, s.data.id))
    expect(links).toHaveLength(1)
    expect(links[0].companyId).toBe(s.data.companyId)
  })

  test('un’azienda nuova senza partita IVA: non si salva niente', async () => {
    const s = await saveCardFor(ctx, {
      contact: { firstName: 'Laura' },
      company: { name: 'Nuova srl', role: '', website: '', vat: '' },
    })
    expect(s).toMatchObject({ ok: false, code: 'invalid' })
    expect(await adminDb.select().from(contacts)).toHaveLength(0)
  })

  test('un file che non è una foto non usa crediti', async () => {
    const r = await readCardFor(ctx, { type: 'application/pdf', bytes: new Uint8Array([1]) })
    expect(r).toMatchObject({ ok: false, code: 'invalid' })
    expect(await adminDb.select().from(aiUsage)).toHaveLength(0)
  })

  test('una foto illeggibile restituisce il credito', async () => {
    const r = await readCardFor(ctx, { ...photo, hint: '[[vuoto]]' })
    expect(r.ok).toBe(false)
    expect(await used()).toBe(0)
  })
})

describe('doppioni', () => {
  test('stesso telefono: stessa persona; stesso nome in città diverse: no', async () => {
    const a = await contact({ firstName: 'Paolo', lastName: 'Verdi', phone: '3451112222' })
    await contact({ firstName: 'Paolino', phone: '3451112222' })
    await contact({ firstName: 'Luca', lastName: 'Neri', address: { city: 'Roma' } })
    await contact({ firstName: 'luca', lastName: 'neri', address: { city: 'Torino' } })
    await contact({ firstName: 'Sara', lastName: 'Gialli' })

    const r = await findDuplicatesFor(ctx)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.checked).toBe(2)
    expect(r.data.groups).toHaveLength(1)
    expect(r.data.groups[0]).toMatchObject({ matchedOn: 'phone', keepId: a })
    expect(r.data.groups[0].members).toHaveLength(2)
    expect(await used()).toBe(1)
  })

  test('nessun possibile doppione: nessun credito usato', async () => {
    await contact({ firstName: 'Sara', lastName: 'Gialli' })
    const r = await findDuplicatesFor(ctx)
    expect(r).toMatchObject({ ok: true, data: { groups: [], checked: 0 } })
    expect(await adminDb.select().from(aiUsage)).toHaveLength(0)
  })
})
