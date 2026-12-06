import { afterAll, beforeEach, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { companies } from '@/db/schema'
import { countWithoutVat, createCompanyFor, updateCompanyFor } from '@/features/companies/service'
import { grantFor } from '@/features/members/permissions'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb, testVat } from './helpers'

// Tappa 10, Task 2: the partita IVA is required for every company, Italian or foreign (choice 2A).

let ctx: ServiceCtx
beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
})
afterAll(resetDb)

test('senza partita IVA o con una sbagliata l’azienda non si crea', async () => {
  expect(await createCompanyFor(ctx, { name: 'Rossi srl' })).toMatchObject({ ok: false, error: 'Scrivi la partita IVA' })
  expect(await createCompanyFor(ctx, { name: 'Rossi srl', vatNumber: '01234567890' })).toMatchObject({ ok: false, code: 'invalid' })
  expect(await adminDb.select().from(companies)).toHaveLength(0)
})

test('si salva senza spazi né prefisso, e un’azienda estera con il suo Paese', async () => {
  const it = await createCompanyFor(ctx, { name: 'Rossi srl', vatNumber: 'IT 0123 456 7897' })
  const de = await createCompanyFor(ctx, { name: 'Müller GmbH', vatNumber: 'DE123456789', vatCountry: 'DE' })
  if (!it.ok || !de.ok) throw new Error('non salvate')
  const rows = await adminDb.select({ vat: companies.vatNumber, country: companies.vatCountry }).from(companies)
  expect(rows).toEqual(expect.arrayContaining([{ vat: '01234567897', country: 'IT' }, { vat: '123456789', country: 'DE' }]))
  expect(await createCompanyFor(ctx, { name: 'X', vatNumber: '1234', vatCountry: 'DE' })).toMatchObject({ ok: false })
  expect(await createCompanyFor(ctx, { name: 'X', vatNumber: '123456789', vatCountry: 'ZZ' })).toMatchObject({ ok: false })
})

test('la stessa partita IVA due volte: il CRM porta all’azienda che c’è già', async () => {
  const a = await createCompanyFor(ctx, { name: 'Rossi srl', vatNumber: testVat(1) })
  if (!a.ok) throw new Error(a.error)
  const b = await createCompanyFor(ctx, { name: 'Rossi Group', vatNumber: testVat(1) })
  expect(b).toMatchObject({ ok: false, code: 'conflict', data: { id: a.data.id } })
  // Modificare la stessa azienda con la sua partita IVA va bene.
  expect((await updateCompanyFor(ctx, a.data.id, { name: 'Rossi srl', vatNumber: testVat(1) })).ok).toBe(true)
  // In un altro account la stessa partita IVA è libera.
  const other = await createTestUser()
  const otherCtx: ServiceCtx = { userId: other.userId, accountId: (await createTestAccount(other.userId)).accountId, role: grantFor('titolare') }
  expect((await createCompanyFor(otherCtx, { name: 'Rossi srl', vatNumber: testVat(1) })).ok).toBe(true)
})

test('le aziende vecchie senza partita IVA restano, si contano e per modificarle serve scriverla', async () => {
  const [old] = await adminDb.insert(companies).values({ accountId: ctx.accountId, name: 'Vecchia snc' }).returning()
  expect(await withUserDb(ctx.userId, tx => countWithoutVat(tx, ctx.accountId))).toBe(1)
  expect(await updateCompanyFor(ctx, old.id, { name: 'Vecchia snc' })).toMatchObject({ ok: false, error: 'Scrivi la partita IVA' })
  expect((await updateCompanyFor(ctx, old.id, { name: 'Vecchia snc', vatNumber: testVat(5) })).ok).toBe(true)
  expect(await withUserDb(ctx.userId, tx => countWithoutVat(tx, ctx.accountId))).toBe(0)
  const [row] = await adminDb.select().from(companies).where(eq(companies.id, old.id))
  expect(row.vatNumber).toBe(testVat(5))
})
