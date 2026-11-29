import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { accounts, catalogItems, companies, contacts, quoteCounters, quotes } from '@/db/schema'
import { saveBusinessFor } from '@/features/accounts/business'
import { grantFor } from '@/features/members/permissions'
import { createDealFor } from '@/features/sales/deals'
import { quotePdf } from '@/features/sales/quote-pdf'
import {
  answerQuoteFor,
  cancelQuoteFor,
  createQuoteFor,
  expireQuotesTx,
  getQuote,
  listQuotes,
  markQuoteGivenFor,
  newVersionFor,
  saveQuoteFor,
  type QuoteInput,
} from '@/features/sales/quotes'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let accountId: string
let ownerId: string
let readerId: string
let anna: string
let rossiSrl: string
const owner = () => ({ userId: ownerId, accountId, role: grantFor('titolare') })
const reader = () => ({ userId: readerId, accountId, role: grantFor('sola_lettura') })

const LINES: QuoteInput['lines'] = [
  { name: 'Ora di lavoro', quantity: '1,5', unit: 'ora', unitPriceCents: 4000, vatRate: 22 },
  { name: 'Materiale', quantity: 2, unitPriceCents: 1250, discountPercent: '10', vatRate: 10 },
]

async function draft() {
  const r = await createQuoteFor(owner(), { contactId: anna, companyId: rossiSrl })
  if (!r.ok) throw new Error(r.error)
  const s = await saveQuoteFor(owner(), r.data.id, { title: 'Bagno', lines: LINES })
  if (!s.ok) throw new Error(s.error)
  return r.data.id
}

beforeEach(async () => {
  await resetDb()
  ownerId = (await createTestUser()).userId
  accountId = (await createTestAccount(ownerId)).accountId
  readerId = (await createTestUser()).userId
  await memberWithRole(accountId, readerId, 'sola_lettura')
  await adminDb
    .update(accounts)
    .set({
      business: { legalName: 'Idraulica Bianchi srl', vatNumber: '01234567890', city: 'Cagliari', quoteTerms: 'Pagamento a 30 giorni.', quoteValidityDays: 15 },
    })
    .where(eq(accounts.id, accountId))
  const [c] = await adminDb
    .insert(contacts)
    .values({ accountId, firstName: 'Anna', lastName: 'Rossi', email: 'anna@example.com' })
    .returning({ id: contacts.id })
  anna = c.id
  const [co] = await adminDb.insert(companies).values({ accountId, name: 'Rossi srl', vatNumber: '09876543210' }).returning({ id: companies.id })
  rossiSrl = co.id
})

describe('quotes', () => {
  test('a draft takes validity and conditions from the settings, and its totals at every save', async () => {
    const id = await draft()
    const q = await withUserDb(ownerId, tx => getQuote(tx, accountId, id))
    expect(q).toMatchObject({ status: 'draft', number: null, terms: 'Pagamento a 30 giorni.', taxableCents: 8250, totalCents: 8250 + 1320 + 225 })
    expect(q!.lines.map(l => [l.name, l.quantity, l.discountPercent])).toEqual([
      ['Ora di lavoro', '1,5', '0'],
      ['Materiale', '2', '10'],
    ])
  })

  test('numbers per year without gaps, also when issued at the same moment; a new version keeps the number', async () => {
    const ids = await Promise.all([draft(), draft(), draft()])
    await Promise.all(ids.map(id => markQuoteGivenFor(owner(), id)))
    const numbers = (await withUserDb(ownerId, tx => listQuotes(tx, accountId))).map(q => q.number).sort()
    const year = new Date().getFullYear()
    expect(numbers).toEqual([`${year}-001`, `${year}-002`, `${year}-003`])

    const v2 = await newVersionFor(owner(), ids[0])
    expect(v2.ok).toBe(true)
    const v2id = v2.ok ? v2.data.id : ''
    await saveQuoteFor(owner(), v2id, { title: 'Bagno', lines: [LINES[0]] })
    const given = await markQuoteGivenFor(owner(), v2id)
    const first = await withUserDb(ownerId, tx => getQuote(tx, accountId, ids[0]))
    expect(given.ok && given.data.number).toBe(`${first!.number} v2`)
    expect(first!.status).toBe('replaced')
    const [counter] = await adminDb.select().from(quoteCounters).where(eq(quoteCounters.accountId, accountId))
    expect(counter.lastNumber).toBe(3)
  })

  test('a sent quote does not change: the snapshot stays when the catalogue or the business change', async () => {
    const id = await draft()
    await markQuoteGivenFor(owner(), id)
    expect((await saveQuoteFor(owner(), id, { lines: [] })).ok).toBe(false)
    await adminDb
      .update(accounts)
      .set({ business: { legalName: 'Altro nome' } })
      .where(eq(accounts.id, accountId))
    await adminDb.insert(catalogItems).values({ accountId, name: 'Ora di lavoro', unitPriceCents: 9999 })
    const q = await withUserDb(ownerId, tx => getQuote(tx, accountId, id))
    expect(q!.snapshot).toMatchObject({
      business: { legalName: 'Idraulica Bianchi srl' },
      customer: { name: 'Anna Rossi', company: 'Rossi srl', vatNumber: '09876543210', email: 'anna@example.com' },
      totals: { totalCents: 9795 },
    })
    const pdf = await quotePdf(q!.snapshot!)
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
    expect(pdf.length).toBeGreaterThan(1000)
  })

  test('nothing to issue without lines or without a customer', async () => {
    const r = await createQuoteFor(owner(), {})
    expect((await markQuoteGivenFor(owner(), r.ok ? r.data.id : '')).ok).toBe(false)
  })

  test('accepted, rejected and cancelled; read only can do none of them', async () => {
    const deal = await createDealFor(owner(), { title: 'Bagno', valueCents: 0, contactId: anna })
    const r = await createQuoteFor(owner(), { dealId: deal.ok ? deal.data.id : '' })
    const id = r.ok ? r.data.id : ''
    await saveQuoteFor(owner(), id, { lines: LINES })
    expect((await markQuoteGivenFor(reader(), id)).ok).toBe(false)
    await markQuoteGivenFor(owner(), id)
    expect((await answerQuoteFor(reader(), id, 'accepted')).ok).toBe(false)
    const a = await answerQuoteFor(owner(), id, 'accepted')
    expect(a.ok && a.data.dealId).toBe(deal.ok && deal.data.id)
    await cancelQuoteFor(owner(), id)
    const q = await withUserDb(ownerId, tx => getQuote(tx, accountId, id))
    expect(q!.status).toBe('cancelled')
  })

  test('a sent quote expires the day after its validity, Rome time', async () => {
    const id = await draft()
    await markQuoteGivenFor(owner(), id)
    await adminDb.update(quotes).set({ validUntil: '2026-12-01' }).where(eq(quotes.id, id))
    // 1 December, 23:30 in Rome: still valid.
    expect(await withUserDb(ownerId, tx => expireQuotesTx(tx, accountId, new Date('2026-12-01T22:30:00Z')))).toBe(0)
    // 2 December, 00:30 in Rome (still 1 December in UTC): expired.
    expect(await withUserDb(ownerId, tx => expireQuotesTx(tx, accountId, new Date('2026-12-01T23:30:00Z')))).toBe(1)
  })

  test('a draft is deleted, not numbered', async () => {
    const id = await draft()
    const r = await cancelQuoteFor(owner(), id)
    expect(r.ok && r.data.deleted).toBe(true)
    expect(await withUserDb(ownerId, tx => listQuotes(tx, accountId))).toEqual([])
  })

  test('the data of the business: checked, saved by who changes the settings, the next drafts use it', async () => {
    expect((await saveBusinessFor(reader(), { legalName: 'X' })).ok).toBe(false)
    expect((await saveBusinessFor(owner(), { vatNumber: '123' })).ok).toBe(false)
    const r = await saveBusinessFor(owner(), {
      legalName: ' Bianchi ',
      iban: 'it60 x054 2811 1010 0000 0123 456',
      quoteTerms: 'Acconto 30%.',
      quoteValidityDays: 10,
      phone: '',
    })
    expect(r.ok && r.data).toEqual({ legalName: 'Bianchi', iban: 'IT60X0542811101000000123456', quoteTerms: 'Acconto 30%.', quoteValidityDays: 10 })
    const id = await draft()
    const q = await withUserDb(ownerId, tx => getQuote(tx, accountId, id))
    expect(q!.terms).toBe('Acconto 30%.')
  })
})
