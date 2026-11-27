import { beforeEach, describe, expect, test } from 'vitest'
import { and, eq, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { campaigns, consents, contacts, emailMessages, emailSettings, emailSuppressions, timelineEvents } from '@/db/schema'
import { rampLimit, recoverInterrupted, runQueueOnce } from '@/features/email/queue'
import { memoryTransport } from '@/features/email/transport'
import { createTestAccount, createTestUser, resetDb, inSendWindow } from './helpers'

let accountId: string
let campaignId: string
const DAY = 86_400_000

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  accountId = (await createTestAccount(o.userId, 'Pizzeria Da Lucia')).accountId
  const [c] = await adminDb
    .insert(campaigns)
    .values({
      accountId,
      name: 'Promo di novembre',
      subject: 'Ciao {{nome|cliente}}',
      status: 'sending',
      blocks: [
        { id: 'h', type: 'heading', text: 'Offerta per {{nome}}', align: 'left' },
        { id: 'b', type: 'button', label: 'Prenota', href: 'https://esempio.it/prenota', align: 'center' },
      ],
    })
    .returning({ id: campaigns.id })
  campaignId = c.id
})

/** A person with consent to promotional emails (checked again when each campaign email leaves). */
async function person(name: string, email: string) {
  const [c] = await adminDb.insert(contacts).values({ accountId, firstName: name, email }).returning({ id: contacts.id })
  await adminDb.insert(consents).values({ accountId, contactId: c.id, purpose: 'email_marketing', status: 'granted', source: 'x', noticeText: 'x' })
  return c.id
}

async function queue(contactId: string, email: string, extra: Partial<typeof emailMessages.$inferInsert> = {}) {
  const [m] = await adminDb
    .insert(emailMessages)
    .values({ accountId, campaignId, contactId, toEmail: email, kind: 'campaign', subject: 'Ciao', ...extra })
    .returning({ id: emailMessages.id })
  return m.id
}

const statusOf = async (id: string) => (await adminDb.select().from(emailMessages).where(eq(emailMessages.id, id)))[0]

describe('runQueueOnce', () => {
  test('two workers at the same time send each email once', async () => {
    await queue(await person('Anna', 'anna@example.com'), 'anna@example.com')
    await queue(await person('Bruno', 'bruno@example.com'), 'bruno@example.com')
    const transport = memoryTransport()
    await Promise.all([runQueueOnce({ transport, now: inSendWindow() }), runQueueOnce({ transport, now: inSendWindow() })])
    expect(transport.sent.map(m => m.to).sort()).toEqual(['anna@example.com', 'bruno@example.com'])
  })

  test('the email is personalised, has the business as sender and the one-click unsubscribe headers', async () => {
    const id = await queue(await person('Anna', 'anna@example.com'), 'anna@example.com')
    const transport = memoryTransport()
    expect(await runQueueOnce({ transport, now: inSendWindow() })).toMatchObject({ sent: 1 })
    const [m] = transport.sent
    expect(m.subject).toBe('Ciao Anna')
    expect(m.from).toMatch(/^"?Pizzeria Da Lucia"? <.+@.+>$/)
    expect(m.html).toContain('Offerta per Anna')
    expect(m.headers['List-Unsubscribe']).toMatch(/^<https?:\/\/.+\/api\/email\/unsubscribe\/.+>/)
    expect(m.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
    expect(m.html).not.toContain('https://esempio.it/prenota') // tracked
    const row = await statusOf(id)
    expect(row).toMatchObject({ status: 'sent', providerId: expect.any(String), links: ['https://esempio.it/prenota'] })
  })

  test('a sent campaign email writes "email_sent" in the history of the person', async () => {
    const anna = await person('Anna', 'anna@example.com')
    await queue(anna, 'anna@example.com')
    await runQueueOnce({ transport: memoryTransport(), now: inSendWindow() })
    const history = await adminDb
      .select()
      .from(timelineEvents)
      .where(and(eq(timelineEvents.entityId, anna), eq(timelineEvents.kind, 'email_sent')))
    expect(history).toHaveLength(1)
    expect(history[0].data).toMatchObject({ campaignName: 'Promo di novembre' })
  })

  test('a blocked address is skipped, nothing is sent', async () => {
    await adminDb.insert(emailSuppressions).values({ email: 'rimbalzo@example.com', reason: 'hard_bounce' })
    const id = await queue(await person('Rita', 'rimbalzo@example.com'), 'Rimbalzo@Example.com')
    const transport = memoryTransport()
    expect(await runQueueOnce({ transport, now: inSendWindow() })).toMatchObject({ skipped: 1, sent: 0 })
    expect(transport.sent).toEqual([])
    expect(await statusOf(id)).toMatchObject({ status: 'skipped', skipReason: expect.stringContaining('rimbalz') })
  })

  test('a suspended account sends no campaigns, but the confirmation emails still go', async () => {
    await adminDb.insert(emailSettings).values({ accountId, suspendedAt: new Date(), suspendedReason: 'Troppe segnalazioni' })
    const anna = await person('Anna', 'anna@example.com')
    const promo = await queue(anna, 'anna@example.com')
    const confirm = await queue(anna, 'anna@example.com', {
      campaignId: null,
      kind: 'confirm',
      subject: 'Conferma l’iscrizione',
      body: { subject: 'Conferma l’iscrizione', blocks: [{ id: 't', type: 'text', html: '<p>Conferma</p>', align: 'left' }] },
    })
    const transport = memoryTransport()
    await runQueueOnce({ transport, now: inSendWindow() })
    expect(await statusOf(promo)).toMatchObject({ status: 'skipped', skipReason: expect.stringContaining('sospes') })
    expect(await statusOf(confirm)).toMatchObject({ status: 'sent' })
  })

  test('a transport error marks that email failed, the others of the batch go', async () => {
    const a = await queue(await person('Anna', 'anna@example.com'), 'anna@example.com', { queuedAt: new Date(Date.now() - 2000) })
    const b = await queue(await person('Bruno', 'bruno@example.com'), 'bruno@example.com')
    const transport = memoryTransport()
    transport.failNext(new Error('Casella piena'))
    expect(await runQueueOnce({ transport, now: inSendWindow() })).toMatchObject({ failed: 1, sent: 1 })
    expect(await statusOf(a)).toMatchObject({ status: 'failed', error: 'Casella piena' })
    expect(await statusOf(b)).toMatchObject({ status: 'sent' })
  })
})

describe('daily ramp-up of new accounts', () => {
  test('rampLimit: 200 in the first week, 1,000 until day 30, then no limit', () => {
    const start = new Date('2026-11-01T09:00:00Z')
    expect(rampLimit(null, start)).toBe(200)
    expect(rampLimit(start, start)).toBe(200)
    expect(rampLimit(start, new Date(start.getTime() + 6 * DAY))).toBe(200)
    expect(rampLimit(start, new Date(start.getTime() + 7 * DAY))).toBe(1000)
    expect(rampLimit(start, new Date(start.getTime() + 29 * DAY))).toBe(1000)
    expect(rampLimit(start, new Date(start.getTime() + 30 * DAY))).toBeNull()
  })

  test('over the limit the email waits for the next day (Rome), then goes', async () => {
    const now = new Date('2026-11-10T10:00:00Z')
    await adminDb.insert(emailSettings).values({ accountId, firstSendAt: new Date(now.getTime() - DAY) })
    const anna = await person('Anna', 'anna@example.com')
    // 200 campaign emails already sent today by this account
    const others = await adminDb
      .insert(contacts)
      .values(Array.from({ length: 200 }, (_, i) => ({ accountId, firstName: `P${i}`, email: `p${i}@example.com` })))
      .returning({ id: contacts.id })
    await adminDb.insert(emailMessages).values(
      others.map((c, i) => ({
        accountId,
        campaignId,
        contactId: c.id,
        toEmail: `p${i}@example.com`,
        kind: 'campaign' as const,
        subject: 'x',
        status: 'sent' as const,
        sentAt: now,
      })),
    )
    const id = await queue(anna, 'anna@example.com', { queuedAt: now })
    const transport = memoryTransport()
    expect(await runQueueOnce({ transport, now })).toMatchObject({ deferred: 1, sent: 0 })
    expect(await statusOf(id)).toMatchObject({ status: 'queued' })
    expect(await runQueueOnce({ transport, now: new Date(now.getTime() + 60_000) })).toMatchObject({ sent: 0 })
    expect(await runQueueOnce({ transport, now: new Date('2026-11-11T08:00:00Z') })).toMatchObject({ sent: 1 })
  })
})

describe('restarts', () => {
  test('an email taken but never finished is marked interrupted and never sent again', async () => {
    const id = await queue(await person('Anna', 'anna@example.com'), 'anna@example.com', {
      status: 'sending',
      claimedAt: new Date(Date.now() - 11 * 60_000),
    })
    expect(await recoverInterrupted()).toBe(1)
    expect(await statusOf(id)).toMatchObject({ status: 'interrupted' })
    const transport = memoryTransport()
    await runQueueOnce({ transport, now: inSendWindow() })
    expect(transport.sent).toEqual([])
  })

  test('a recent "sending" row is left alone', async () => {
    const id = await queue(await person('Anna', 'anna@example.com'), 'anna@example.com', { status: 'sending', claimedAt: new Date() })
    expect(await recoverInterrupted()).toBe(0)
    expect(await statusOf(id)).toMatchObject({ status: 'sending' })
  })
})

test('sent emails count only once per person and campaign (unique key)', async () => {
  const anna = await person('Anna', 'anna@example.com')
  await queue(anna, 'anna@example.com')
  await expect(queue(anna, 'anna@example.com')).rejects.toThrow()
  expect((await adminDb.execute(sql`select count(*)::int as n from email_messages`))[0]).toEqual({ n: 1 })
})
