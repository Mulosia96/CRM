import { beforeEach, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { companies } from '@/db/schema'
import { createCompanyFor, updateCompanyFor } from '@/features/companies/service'
import { analyzeRows } from '@/features/import/analyze'
import { grantFor } from '@/features/members/permissions'
import { filterWhere } from '@/features/segments/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb, testVat } from './helpers'

let ctx: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
})

const revenueOf = async (id: string) => (await adminDb.select().from(companies).where(eq(companies.id, id)))[0].annualRevenueCents

test('the annual revenue is typed in euro, cleared when empty, kept when missing', async () => {
  const r = await createCompanyFor(ctx, { name: 'Rossi srl', annualRevenue: '120.000', vatNumber: testVat(2) })
  if (!r.ok) throw new Error(r.error)
  expect(await revenueOf(r.data.id)).toBe(12_000_000)
  await updateCompanyFor(ctx, r.data.id, { name: 'Rossi srl', vatNumber: testVat(2) })
  expect(await revenueOf(r.data.id)).toBe(12_000_000)
  await updateCompanyFor(ctx, r.data.id, { name: 'Rossi srl', annualRevenue: '', vatNumber: testVat(2) })
  expect(await revenueOf(r.data.id)).toBeNull()
  const bad = await createCompanyFor(ctx, { name: 'X', annualRevenue: 'tanti', vatNumber: testVat(3) })
  expect(bad.ok).toBe(false)
})

test('segments filter on the annual revenue', async () => {
  for (const [name, euro] of [
    ['A', 5_000],
    ['B', 80_000],
  ] as const)
    await createCompanyFor(ctx, { name, annualRevenue: euro, vatNumber: testVat(euro) })
  const where = await withUserDb(ctx.userId, tx =>
    filterWhere(tx, ctx.accountId, 'company', { match: 'all', conditions: [{ field: 'annual_revenue', op: 'gte', value: '50000' }] }),
  )
  const rows = await withUserDb(ctx.userId, tx => tx.select({ name: companies.name }).from(companies).where(where))
  expect(rows.map(r => r.name)).toEqual(['B'])
})

test('the import reads the annual revenue', () => {
  const r = analyzeRows(
    'company',
    ['Ragione sociale', 'Fatturato', 'P.IVA'],
    [
      ['Rossi', '1.234,56', testVat(10)],
      ['Bianchi', 'boh', testVat(11)],
    ],
    { 'Ragione sociale': 'name', Fatturato: 'annual_revenue', 'P.IVA': 'vat_number' },
    [],
  )
  expect(r.valid[0].kind === 'company' && r.valid[0].company.annualRevenueCents).toBe(123456)
  expect(r.errors[0].messages).toContain('Il fatturato annuo non è un importo (es. 120.000)')
})
