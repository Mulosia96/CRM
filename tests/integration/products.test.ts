import { eq } from 'drizzle-orm'
import ExcelJS from 'exceljs'
import { beforeEach, describe, expect, test } from 'vitest'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { catalogItems, companies, quotes, subscriptions } from '@/db/schema'
import { grantFor } from '@/features/members/permissions'
import { createOrderFor } from '@/features/orders/service'
import {
  deleteProductFor,
  listProducts,
  pricesOf,
  productUse,
  saveProductFor,
  savePriceListFor,
  searchProducts,
  setCompanyPriceListFor,
  setProductActiveFor,
  priceListOfQuote,
  getProduct,
} from '@/features/products/service'
import { exportProductsFor, importProductsFor } from '@/features/products/transfer'
import { createTestAccount, createTestUser, memberWithRole, resetDb, testVat } from './helpers'

let accountId: string
let ownerId: string
let readerId: string
let cashId: string
const owner = () => ({ userId: ownerId, accountId, role: grantFor('titolare') })
const reader = () => ({ userId: readerId, accountId, role: grantFor('sola_lettura') })
const cash = () => ({ userId: cashId, accountId, role: grantFor('cassa') })

beforeEach(async () => {
  await resetDb()
  ownerId = (await createTestUser()).userId
  accountId = (await createTestAccount(ownerId)).accountId
  readerId = (await createTestUser()).userId
  await memberWithRole(accountId, readerId, 'sola_lettura')
  cashId = (await createTestUser()).userId
  await memberWithRole(accountId, cashId, 'cassa')
})

const product = async (name: string, extra: Partial<Parameters<typeof saveProductFor>[2]> = {}) => {
  const r = await saveProductFor(owner(), null, { name, unitPriceCents: 1000, vatRate: 22, ...extra })
  if (!r.ok) throw new Error(r.error)
  return r.data.id
}

describe('products', () => {
  test('create, search by name or code, codes do not repeat, read only cannot change them', async () => {
    const id = await product('Caffè in grani 1 kg', { code: 'CAF-1', category: 'Caffè', unit: 'confezione' })
    await product('Tazzina', { code: 'TAZ' })
    expect((await saveProductFor(owner(), null, { name: 'Altro', code: 'caf-1', unitPriceCents: 1, vatRate: 22 })).ok).toBe(false)
    expect((await saveProductFor(reader(), null, { name: 'X', unitPriceCents: 1, vatRate: 22 })).ok).toBe(false)
    const byCode = await withUserDb(readerId, tx => listProducts(tx, accountId, { q: 'caf-' }))
    expect(byCode.rows.map(r => r.id)).toEqual([id])
    const found = await withUserDb(cashId, tx => searchProducts(tx, accountId, 'tazz'))
    expect(found).toMatchObject([{ name: 'Tazzina', unitPriceCents: 1000 }])
  })

  test('the purchase cost and the price lists only on the plans with them', async () => {
    await adminDb.update(subscriptions).set({ planKey: 'base' }).where(eq(subscriptions.accountId, accountId))
    const id = await product('Finestra', { costCents: 500 })
    expect((await withUserDb(ownerId, tx => getProduct(tx, accountId, id)))?.costCents).toBeNull()
    expect((await savePriceListFor(owner(), null, 'Rivenditori')).ok).toBe(false)
    await adminDb.update(subscriptions).set({ planKey: 'pro' }).where(eq(subscriptions.accountId, accountId))
    expect((await saveProductFor(owner(), id, { name: 'Finestra', unitPriceCents: 1000, vatRate: 22, costCents: 500 })).ok).toBe(true)
    expect((await withUserDb(ownerId, tx => getProduct(tx, accountId, id)))?.costCents).toBe(500)
  })

  test('a company with a price list gets its prices in the quotes', async () => {
    await adminDb.update(subscriptions).set({ planKey: 'pro' }).where(eq(subscriptions.accountId, accountId))
    const list = await savePriceListFor(owner(), null, 'Rivenditori')
    if (!list.ok) throw new Error(list.error)
    const id = await product('Finestra', { unitPriceCents: 45000 })
    await product('Porta', { unitPriceCents: 30000 })
    expect((await saveProductFor(owner(), id, { name: 'Finestra', unitPriceCents: 45000, vatRate: 22, prices: { [list.data.id]: 40000 } })).ok).toBe(true)
    expect(await withUserDb(ownerId, tx => pricesOf(tx, accountId, id))).toEqual({ [list.data.id]: 40000 })
    const [company] = await adminDb.insert(companies).values({ accountId, name: 'Serramenti Sud', vatNumber: testVat(1) }).returning({ id: companies.id })
    expect((await setCompanyPriceListFor(owner(), company.id, list.data.id)).ok).toBe(true)
    const [quote] = await adminDb
      .insert(quotes)
      .values({ accountId, companyId: company.id, validUntil: '2027-01-31' })
      .returning({ id: quotes.id })
    const prices = await withUserDb(ownerId, async tx => searchProducts(tx, accountId, '', await priceListOfQuote(tx, accountId, quote.id)))
    expect(prices.map(p => [p.name, p.unitPriceCents])).toEqual([
      ['Finestra', 40000],
      ['Porta', 30000],
    ])
  })

  test('a product in an order cannot be deleted, only taken out of the active ones', async () => {
    const id = await product('Cornetto', { unitPriceCents: 150 })
    const free = await product('Prova')
    const order = await createOrderFor(cash(), { channel: 'banco', lines: [{ productId: id, name: 'Cornetto', quantity: 3, unitPriceCents: 150 }] })
    expect(order.ok).toBe(true)
    const use = await withUserDb(ownerId, tx => productUse(tx, accountId, id, grantFor('titolare')))
    expect(use).toMatchObject({ orders: 1, sold12m: 3, revenue12mCents: 450 })
    const refused = await deleteProductFor(owner(), id)
    expect(refused).toMatchObject({ ok: false, code: 'conflict' })
    expect((await setProductActiveFor(owner(), id, false)).ok).toBe(true)
    expect((await withUserDb(cashId, tx => searchProducts(tx, accountId, 'corn'))).length).toBe(0)
    expect((await deleteProductFor(owner(), free)).ok).toBe(true)
  })

  test('an order cannot point to a product of another business', async () => {
    const otherOwner = (await createTestUser()).userId
    const other = (await createTestAccount(otherOwner)).accountId
    const [foreign] = await adminDb.insert(catalogItems).values({ accountId: other, name: 'Altrui', unitPriceCents: 100 }).returning({ id: catalogItems.id })
    const r = await createOrderFor(cash(), { channel: 'banco', lines: [{ productId: foreign.id, name: 'Altrui', quantity: 1, unitPriceCents: 100 }] })
    expect(r.ok).toBe(false)
  })

  test('export and import back: the code updates, the rows with problems are listed', async () => {
    await product('Caffè', { code: 'CAF', unitPriceCents: 900 })
    const exported = await exportProductsFor(owner())
    if (!exported.ok) throw new Error(exported.error)
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(exported.data.bytes.buffer as ArrayBuffer)
    expect(wb.worksheets[0].getRow(1).values).toContain('Codice')
    const csv = ['Codice;Nome;Prezzo;IVA;Categoria', 'CAF;Caffè;9,50;22;Bar', ';Brioche;1,20;10;Bar', 'X;;abc;7;'].join('\n')
    const r = await importProductsFor(owner(), { name: 'prodotti.csv', bytes: new TextEncoder().encode(csv) })
    expect(r).toMatchObject({ ok: true, data: { created: 1, updated: 1 } })
    if (r.ok) expect(r.data.errors).toMatchObject([{ row: 4 }])
    const rows = (await withUserDb(ownerId, tx => listProducts(tx, accountId))).rows
    expect(rows.map(p => [p.name, p.unitPriceCents, p.category])).toEqual([
      ['Brioche', 120, 'Bar'],
      ['Caffè', 950, 'Bar'],
    ])
    expect((await importProductsFor(reader(), { name: 'p.csv', bytes: new TextEncoder().encode(csv) })).ok).toBe(false)
  })
})
