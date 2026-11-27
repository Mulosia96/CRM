import { beforeEach, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { contacts, emailMessages, emailSettings, emailSuppressions, timelineEvents } from '@/db/schema'
import { runQueueOnce } from '@/features/email/queue'
import { sendSingleEmailFor } from '@/features/email/single'
import { memoryTransport } from '@/features/email/transport'
import { grantFor } from '@/features/members/permissions'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb, inSendWindow } from './helpers'

let accountId: string
let contactId: string
let collaboratore: ServiceCtx
let cassa: ServiceCtx
let readOnly: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  accountId = (await createTestAccount(o.userId, 'Pizzeria Da Lucia')).accountId
  const members: ServiceCtx[] = []
  for (const preset of ['collaboratore', 'cassa', 'sola_lettura'] as const) {
    const u = await createTestUser()
    await memberWithRole(accountId, u.userId, preset)
    members.push({ userId: u.userId, accountId, role: grantFor(preset) })
  }
  ;[collaboratore, cassa, readOnly] = members
  const [p] = await adminDb.insert(contacts).values({ accountId, firstName: 'Anna', email: 'anna@example.com' }).returning({ id: contacts.id })
  contactId = p.id
  await adminDb.insert(emailSettings).values({ accountId, replyTo: 'info@dalucia.it' })
})

const message = { subject: 'La sua prenotazione', text: 'Buongiorno Anna,\nle confermiamo il tavolo per sabato alle 20.' }

test('a person who edits contacts writes to one of them: a single email in the queue, with no consent needed', async () => {
  const r = await sendSingleEmailFor(collaboratore, contactId, message)
  expect(r).toEqual({ ok: true, data: null })
  const rows = await adminDb.select().from(emailMessages).where(eq(emailMessages.contactId, contactId))
  expect(rows).toMatchObject([
    { kind: 'single', status: 'queued', toEmail: 'anna@example.com', subject: 'La sua prenotazione', createdBy: collaboratore.userId },
  ])
})

test('the till role can write too, even without seeing the campaigns', async () => {
  expect(await sendSingleEmailFor(cassa, contactId, message)).toEqual({ ok: true, data: null })
})

test('read only: not allowed', async () => {
  expect(await sendSingleEmailFor(readOnly, contactId, message)).toMatchObject({ ok: false, code: 'forbidden' })
})

test('a blocked address says why', async () => {
  await adminDb.insert(emailSuppressions).values({ email: 'anna@example.com', reason: 'hard_bounce' })
  expect(await sendSingleEmailFor(collaboratore, contactId, message)).toMatchObject({ ok: false, error: 'Questo indirizzo non riceve email: è rimbalzato' })
})

test('a contact without an email, or an empty subject, is refused', async () => {
  const [p] = await adminDb.insert(contacts).values({ accountId, firstName: 'Bruno' }).returning({ id: contacts.id })
  expect(await sendSingleEmailFor(collaboratore, p.id, message)).toMatchObject({ ok: false })
  expect(await sendSingleEmailFor(collaboratore, contactId, { subject: ' ', text: 'x' })).toMatchObject({ ok: false, code: 'invalid' })
})

test('at most 50 a day for each person', async () => {
  await adminDb
    .insert(emailMessages)
    .values(
      Array.from({ length: 50 }, () => ({
        accountId,
        contactId,
        toEmail: 'anna@example.com',
        kind: 'single' as const,
        subject: 'x',
        createdBy: collaboratore.userId,
      })),
    )
  expect(await sendSingleEmailFor(collaboratore, contactId, message)).toMatchObject({ ok: false, code: 'invalid' })
  expect(await sendSingleEmailFor(cassa, contactId, message)).toEqual({ ok: true, data: null })
})

test('once sent it is in the timeline of the contact, in the style of the business, without unsubscribe, answering to the business', async () => {
  await sendSingleEmailFor(collaboratore, contactId, message)
  const transport = memoryTransport()
  await runQueueOnce({ transport, now: inSendWindow() })
  expect(transport.sent).toHaveLength(1)
  const sent = transport.sent[0]
  expect(sent).toMatchObject({ to: 'anna@example.com', subject: 'La sua prenotazione', replyTo: 'info@dalucia.it' })
  expect(sent.text).toContain('le confermiamo il tavolo per sabato alle 20.')
  expect(sent.html).not.toContain('disiscrizione')
  expect(sent.headers?.['List-Unsubscribe']).toBeUndefined()
  const [event] = await adminDb
    .select()
    .from(timelineEvents)
    .where(and(eq(timelineEvents.entityId, contactId), eq(timelineEvents.kind, 'email_single')))
  expect(event.data).toMatchObject({ subject: 'La sua prenotazione' })
})
