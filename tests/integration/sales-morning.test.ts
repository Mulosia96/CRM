import { beforeEach, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { accounts, contacts, emailMessages, quotes, timelineEvents } from '@/db/schema'
import { grantFor } from '@/features/members/permissions'
import { savePreferencesFor } from '@/features/preferences/service'
import { maybeRunMorning } from '@/features/sales/morning'
import { createQuoteFor, markQuoteGivenFor, saveQuoteFor } from '@/features/sales/quotes'
import { createReminderFor } from '@/features/sales/reminders'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

// Plan tappa 7, Task 8: the morning email at 8 Rome time and the daily expiry of quotes, with a fake clock.

let accountId: string
let owner: ServiceCtx
let staff: ServiceCtx
let ownerEmail: string
let staffEmail: string

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  ownerEmail = o.email
  accountId = (await createTestAccount(o.userId, 'Idraulica Bianchi')).accountId
  await adminDb
    .update(accounts)
    .set({ modules: { loyalty: false, orders: false, sales: true, campaigns: false, events: false } })
    .where(eq(accounts.id, accountId))
  owner = { userId: o.userId, accountId, role: grantFor('titolare') }
  const s = await createTestUser()
  staffEmail = s.email
  await memberWithRole(accountId, s.userId, 'collaboratore')
  staff = { userId: s.userId, accountId, role: grantFor('collaboratore') }
})

const morningEmails = () => adminDb.select().from(emailMessages).where(eq(emailMessages.kind, 'system'))

test('at 8 in Rome, one email for each person with something to do today or late; once a day', async () => {
  await createReminderFor(owner, { title: 'Chiamare Rossi', dueOn: '2026-12-02', dueTime: '10:30' })
  await createReminderFor(owner, { title: 'Mandare il listino', dueOn: '2026-11-28' })
  await createReminderFor(owner, { title: 'Domani', dueOn: '2026-12-03' })
  await createReminderFor(owner, { title: 'Per il collaboratore', dueOn: '2026-12-02', assignedUserId: staff.userId })

  // 7:59 in Rome (UTC+1 in winter): too early.
  expect(await maybeRunMorning(new Date('2026-12-02T06:59:00Z'))).toBe(false)
  expect(await maybeRunMorning(new Date('2026-12-02T07:00:00Z'))).toBe(true)
  expect(await maybeRunMorning(new Date('2026-12-02T07:05:00Z'))).toBe(false)

  const sent = await morningEmails()
  expect(sent.map(m => m.toEmail).sort()).toEqual([ownerEmail, staffEmail].sort())
  const mine = sent.find(m => m.toEmail === ownerEmail)!
  expect(mine.subject).toBe('Da fare oggi: 2 promemoria – Idraulica Bianchi')
  const html = JSON.stringify(mine.body)
  expect(html).toContain('Mandare il listino')
  expect(html).toContain('in ritardo')
  expect(html).toContain('Chiamare Rossi')
  expect(html).not.toContain('Domani')
})

test('nothing to do, no email; switched off, no email', async () => {
  await createReminderFor(staff, { title: 'Ripassare', dueOn: '2026-12-02' })
  await savePreferencesFor({ userId: staff.userId }, { morningEmail: false })
  await maybeRunMorning(new Date('2026-12-02T09:00:00Z'))
  expect(await morningEmails()).toEqual([])
})

test('summer time: 8 in Rome is 6 UTC', async () => {
  await createReminderFor(owner, { title: 'Estate', dueOn: '2027-03-29' })
  // Day after the change to summer time (28 March 2027).
  expect(await maybeRunMorning(new Date('2027-03-29T05:59:00Z'))).toBe(false)
  expect(await maybeRunMorning(new Date('2027-03-29T06:00:00Z'))).toBe(true)
  expect(await morningEmails()).toHaveLength(1)
})

test('the same morning, sent quotes past their validity expire and it is told in their history', async () => {
  const [c] = await adminDb.insert(contacts).values({ accountId, firstName: 'Anna' }).returning({ id: contacts.id })
  const r = await createQuoteFor(owner, { contactId: c.id })
  const id = r.ok ? r.data.id : ''
  await saveQuoteFor(owner, id, { lines: [{ name: 'Lavoro', quantity: 1, unitPriceCents: 1000, vatRate: 22 }] })
  await markQuoteGivenFor(owner, id)
  await adminDb.update(quotes).set({ validUntil: '2026-12-01' }).where(eq(quotes.id, id))
  await maybeRunMorning(new Date('2026-12-02T07:30:00Z'))
  const [q] = await adminDb.select({ status: quotes.status }).from(quotes).where(eq(quotes.id, id))
  expect(q.status).toBe('expired')
  const events = await adminDb.select({ data: timelineEvents.data }).from(timelineEvents).where(eq(timelineEvents.kind, 'quote'))
  expect(events.map(e => e.data.op)).toContain('expired')
})
