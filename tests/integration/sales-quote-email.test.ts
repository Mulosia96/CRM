import { afterEach, beforeEach, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { accounts, contacts, emailMessages, emailSuppressions, quoteCounters, timelineEvents } from '@/db/schema'
import { runQueueOnce } from '@/features/email/queue'
import { signToken } from '@/features/email/tokens'
import { memoryTransport } from '@/features/email/transport'
import { trackOpen } from '@/features/email/unsubscribe'
import { grantFor } from '@/features/members/permissions'
import { createDealFor } from '@/features/sales/deals'
import { sendQuoteFor } from '@/features/sales/quote-email'
import { cancelQuoteFor, createQuoteFor, getQuote, saveQuoteFor } from '@/features/sales/quotes'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

// Plan tappa 7, Task 6 and Review Focus 5: a quote by email is a service email with the PDF attached.

let accountId: string
let ownerId: string
let anna: string
let dealId: string
let staff: ServiceCtx
let cassa: ServiceCtx
const owner = (): ServiceCtx => ({ userId: ownerId, accountId, role: grantFor('titolare') })
const text = 'Buongiorno Anna,\n\nin allegato il preventivo.'

async function draft() {
  const r = await createQuoteFor(owner(), { dealId })
  if (!r.ok) throw new Error(r.error)
  await saveQuoteFor(owner(), r.data.id, { title: 'Bagno', lines: [{ name: 'Ora di lavoro', quantity: 2, unitPriceCents: 4000, vatRate: 22 }] })
  return r.data.id
}

beforeEach(async () => {
  await resetDb()
  ownerId = (await createTestUser()).userId
  accountId = (await createTestAccount(ownerId, 'Idraulica Bianchi')).accountId
  await adminDb
    .update(accounts)
    .set({ business: { legalName: 'Idraulica Bianchi srl', email: 'ufficio@bianchi.it' } })
    .where(eq(accounts.id, accountId))
  const s = await createTestUser()
  await memberWithRole(accountId, s.userId, 'collaboratore')
  staff = { userId: s.userId, accountId, role: grantFor('collaboratore') }
  const c = await createTestUser()
  await memberWithRole(accountId, c.userId, 'cassa')
  cassa = { userId: c.userId, accountId, role: grantFor('cassa') }
  // No marketing consent: a quote does not need it.
  const [p] = await adminDb.insert(contacts).values({ accountId, firstName: 'Anna', email: 'anna@example.com' }).returning({ id: contacts.id })
  anna = p.id
  const d = await createDealFor(owner(), { title: 'Bagno Rossi', valueCents: 0, contactId: anna })
  dealId = d.ok ? d.data.id : ''
})

afterEach(() => {
  delete process.env.EMAIL_TEST_ALLOWLIST
  delete process.env.EMAIL_TRANSPORT
})

test('sending a draft gives it its number and queues one service email; the cash desk cannot', async () => {
  const id = await draft()
  expect((await sendQuoteFor(cassa, id, { text })).ok).toBe(false)
  const r = await sendQuoteFor(staff, id, { text })
  const year = new Date().getFullYear()
  expect(r).toEqual({ ok: true, data: { number: `${year}-001`, to: 'anna@example.com' } })
  const q = await withUserDb(ownerId, tx => getQuote(tx, accountId, id))
  expect(q).toMatchObject({ status: 'sent', number: `${year}-001` })
  expect(q!.snapshot!.customer.email).toBe('anna@example.com')
  const rows = await adminDb.select().from(emailMessages).where(eq(emailMessages.quoteId, id))
  expect(rows).toMatchObject([
    { kind: 'quote', status: 'queued', toEmail: 'anna@example.com', subject: `Preventivo ${year}-001 – Idraulica Bianchi srl`, createdBy: staff.userId },
  ])
})

test('the worker sends it at night too, with the PDF attached, answers to the business and no unsubscribe link', async () => {
  const id = await draft()
  await sendQuoteFor(owner(), id, { text })
  const transport = memoryTransport()
  // 23:30 in Rome: outside the window of the campaigns, a service email leaves anyway.
  await runQueueOnce({ transport, now: new Date('2026-12-01T22:30:00Z') })
  expect(transport.sent).toHaveLength(1)
  const m = transport.sent[0]
  expect(m).toMatchObject({ to: 'anna@example.com', replyTo: 'ufficio@bianchi.it' })
  expect(m.text).toContain('in allegato il preventivo.')
  expect(m.headers['List-Unsubscribe']).toBeUndefined()
  expect(m.html).not.toContain('disiscrizione')
  const pdf = m.attachments![0]
  expect(pdf).toMatchObject({ contentType: 'application/pdf', filename: `preventivo-${new Date().getFullYear()}-001.pdf` })
  expect(pdf.content.subarray(0, 5).toString()).toBe('%PDF-')
})

test('a blocked address is refused before the number is given; the allowlist of the trial phase applies', async () => {
  const id = await draft()
  await adminDb.insert(emailSuppressions).values({ email: 'anna@example.com', reason: 'hard_bounce' })
  expect(await sendQuoteFor(owner(), id, { text })).toMatchObject({ ok: false, code: 'invalid' })
  expect((await withUserDb(ownerId, tx => getQuote(tx, accountId, id)))!.status).toBe('draft')
  expect(await adminDb.select().from(quoteCounters)).toEqual([])
  await adminDb.delete(emailSuppressions)

  process.env.EMAIL_TRANSPORT = 'ses'
  process.env.EMAIL_TEST_ALLOWLIST = 'simone@example.com'
  expect(await sendQuoteFor(owner(), id, { text })).toMatchObject({
    ok: false,
    error: 'In questa fase di prova le email partono solo verso gli indirizzi di prova',
  })
  process.env.EMAIL_TEST_ALLOWLIST = 'anna@example.com'
  expect((await sendQuoteFor(owner(), id, { text })).ok).toBe(true)
})

test('a customer without email, or an empty message, is refused', async () => {
  const id = await draft()
  expect(await sendQuoteFor(owner(), id, { text: ' ' })).toMatchObject({ ok: false, code: 'invalid' })
  await adminDb.update(contacts).set({ email: null }).where(eq(contacts.id, anna))
  expect(await sendQuoteFor(owner(), id, { text })).toMatchObject({ ok: false, code: 'invalid' })
})

test('the first opening is told in the history of the deal and of the person, once', async () => {
  const id = await draft()
  await sendQuoteFor(owner(), id, { text })
  const [m] = await adminDb.select().from(emailMessages).where(eq(emailMessages.quoteId, id))
  await trackOpen(signToken({ m: m.id, p: 'o' }))
  await trackOpen(signToken({ m: m.id, p: 'o' }))
  const ops = (
    await adminDb.select({ data: timelineEvents.data, entityType: timelineEvents.entityType }).from(timelineEvents).where(eq(timelineEvents.kind, 'quote'))
  )
    .filter(e => e.data.op === 'opened')
    .map(e => e.entityType)
    .sort()
  expect(ops).toEqual(['contact', 'deal'])
})

test('an issued quote can be sent again; a quote cancelled before leaving is not sent', async () => {
  const id = await draft()
  await sendQuoteFor(owner(), id, { text })
  expect((await sendQuoteFor(owner(), id, { text })).ok).toBe(true)
  await cancelQuoteFor(owner(), id)
  const transport = memoryTransport()
  const run = await runQueueOnce({ transport })
  expect(run.skipped).toBe(2)
  expect(transport.sent).toEqual([])
  expect((await sendQuoteFor(owner(), id, { text })).ok).toBe(false)
})
