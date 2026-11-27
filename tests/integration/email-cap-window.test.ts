import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { campaigns, consents, contacts, emailMessages, emailSettings, listSubscriptions, mailingLists } from '@/db/schema'
import { summaryFor } from '@/features/campaigns/send'
import { setSkipOverAdviceFor } from '@/features/campaigns/service'
import { runQueueOnce } from '@/features/email/queue'
import { saveSendingRulesFor } from '@/features/email/settings'
import { memoryTransport } from '@/features/email/transport'
import { overWeeklyAdvice } from '@/features/email/weekly-advice'
import { grantFor } from '@/features/members/permissions'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let owner: ServiceCtx
let accountId: string
const HOUR = 3_600_000
const DAY = 24 * HOUR
/** Tuesday 1 December 2026, 10:00 in Rome. */
const T0 = new Date('2026-12-01T09:00:00Z')

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  accountId = (await createTestAccount(o.userId, 'Pizzeria Da Lucia')).accountId
  owner = { userId: o.userId, accountId, role: grantFor('titolare') }
})

async function person(name: string) {
  const [c] = await adminDb
    .insert(contacts)
    .values({ accountId, firstName: name, email: `${name.toLowerCase()}@example.com` })
    .returning({ id: contacts.id })
  await adminDb.insert(consents).values({ accountId, contactId: c.id, purpose: 'email_marketing', status: 'granted', source: 'x', noticeText: 'x' })
  return c.id
}

/** Promotional emails already sent to a person, one a day before `before`. */
async function sentBefore(contactId: string, n: number, before = T0, kind: 'campaign' | 'single' = 'campaign') {
  for (let i = 1; i <= n; i++)
    await adminDb.insert(emailMessages).values({
      accountId,
      contactId,
      kind,
      toEmail: 'x@example.com',
      subject: 'x',
      status: 'sent',
      sentAt: new Date(before.getTime() - i * DAY),
    })
}

async function queuedCampaign(contactId: string, queuedAt: Date, kind: 'campaign' | 'confirm' = 'campaign') {
  const [c] = await adminDb.insert(campaigns).values({ accountId, name: 'Promo', subject: 'Ciao', blocks: [], status: 'sending' }).returning()
  const [m] = await adminDb
    .insert(emailMessages)
    .values({
      accountId,
      campaignId: kind === 'campaign' ? c.id : null,
      contactId,
      kind,
      toEmail: `${contactId.slice(0, 8)}@example.com`,
      subject: 'Ciao',
      queuedAt,
      body: kind === 'confirm' ? { subject: 'Conferma', blocks: [] } : null,
    })
    .returning()
  // the address of the contact must match for a campaign
  await adminDb.update(contacts).set({ email: m.toEmail }).where(eq(contacts.id, contactId))
  return m.id
}
const row = async (id: string) => (await adminDb.select().from(emailMessages).where(eq(emailMessages.id, id)))[0]

describe('the weekly advice is advice, not a limit', () => {
  test('three promotional emails in the week leave, and the fourth leaves too', async () => {
    const anna = await person('Anna')
    await sentBefore(anna, 3)
    const id = await queuedCampaign(anna, T0)
    expect(await runQueueOnce({ transport: memoryTransport(), now: T0 })).toMatchObject({ sent: 1 })
    expect((await row(id)).status).toBe('sent')
  })

  test('overWeeklyAdvice counts who got 3 and not who got 2; with an advice of 5 nobody', async () => {
    const anna = await person('Anna')
    const bruno = await person('Bruno')
    const carla = await person('Carla')
    await sentBefore(anna, 3)
    await sentBefore(bruno, 2)
    await sentBefore(carla, 2)
    await sentBefore(carla, 3, T0, 'single') // emails from the card do not count
    const over = await withUserDb(owner.userId, tx => overWeeklyAdvice(tx, accountId, [anna, bruno, carla], T0))
    expect(over).toEqual([{ contactId: anna, count: 3 }])
    expect(await saveSendingRulesFor(owner, { sendFromHour: 8, sendToHour: 21, weeklyAdvice: 5 })).toMatchObject({ ok: true })
    expect(await withUserDb(owner.userId, tx => overWeeklyAdvice(tx, accountId, [anna, bruno], T0))).toEqual([])
    // An email of 8 days ago is out of the week.
    expect(await withUserDb(owner.userId, tx => overWeeklyAdvice(tx, accountId, [anna], new Date(T0.getTime() + 5 * DAY)))).toEqual([])
  })

  test('the summary of a campaign says how many are over it, and "Togli queste persone dal pubblico" leaves them out', async () => {
    const anna = await person('Anna')
    const bruno = await person('Bruno')
    const [list] = await adminDb.insert(mailingLists).values({ accountId, name: 'Clienti' }).returning()
    for (const p of [anna, bruno])
      await adminDb.insert(listSubscriptions).values({ accountId, listId: list.id, contactId: p, status: 'subscribed', source: 'manual' })
    await sentBefore(anna, 3, new Date())
    const [c] = await adminDb
      .insert(campaigns)
      .values({ accountId, name: 'Promo', subject: 'Ciao', blocks: [], audience: { lists: [list.id], segments: [], excludeLists: [], excludeSegments: [] } })
      .returning()
    const before = await summaryFor(owner, c.id)
    expect(before).toMatchObject({ ok: true, data: { recipients: 2, overAdvice: 1, weeklyAdvice: 3, skipOverAdvice: false } })
    expect(await setSkipOverAdviceFor(owner, c.id, true)).toMatchObject({ ok: true })
    const after = await summaryFor(owner, c.id)
    expect(after).toMatchObject({ ok: true, data: { recipients: 1, overAdvice: 0, skipOverAdvice: true } })
    if (after.ok) expect(after.data.overAdvice).toBe(0)
  })

  test('the window and the advice are changed in the settings, with checks', async () => {
    expect(await saveSendingRulesFor(owner, { sendFromHour: 21, sendToHour: 8, weeklyAdvice: 3 })).toMatchObject({ ok: false, code: 'invalid' })
    expect(await saveSendingRulesFor(owner, { sendFromHour: 8, sendToHour: 21, weeklyAdvice: 0 })).toMatchObject({ ok: false, code: 'invalid' })
    const cassa = { ...owner, role: grantFor('cassa') }
    expect(await saveSendingRulesFor(cassa, { sendFromHour: 9, sendToHour: 20, weeklyAdvice: 2 })).toMatchObject({ ok: false, code: 'forbidden' })
  })
})

describe('the window of the day', () => {
  for (const [label, at, opening] of [
    ['a winter day', '2026-12-01T21:30:00Z', '2026-12-02T07:00:00.000Z'],
    ['the night of summer time (29 March 2026)', '2026-03-28T21:30:00Z', '2026-03-29T06:00:00.000Z'],
    ['the night of winter time (25 October 2026)', '2026-10-24T20:30:00Z', '2026-10-25T07:00:00.000Z'],
  ] as const) {
    test(`a promotional email queued at 22:30 leaves at 8:00 (${label})`, async () => {
      const anna = await person('Anna')
      const id = await queuedCampaign(anna, new Date(at))
      const transport = memoryTransport()
      expect(await runQueueOnce({ transport, now: new Date(at) })).toMatchObject({ deferred: 1, sent: 0 })
      expect((await row(id)).queuedAt.toISOString()).toBe(opening)
      expect(await runQueueOnce({ transport, now: new Date(Date.parse(opening) - 60_000) })).toMatchObject({ sent: 0 })
      expect(await runQueueOnce({ transport, now: new Date(opening) })).toMatchObject({ sent: 1 })
    })
  }

  test('a service email (confirmation) at 23:00 leaves at once', async () => {
    const anna = await person('Anna')
    const night = new Date('2026-12-01T22:00:00Z')
    await queuedCampaign(anna, night, 'confirm')
    expect(await runQueueOnce({ transport: memoryTransport(), now: night })).toMatchObject({ sent: 1 })
  })

  test('the window of the business counts', async () => {
    await adminDb.insert(emailSettings).values({ accountId, sendFromHour: 0, sendToHour: 24 })
    const anna = await person('Anna')
    const night = new Date('2026-12-01T22:00:00Z')
    await queuedCampaign(anna, night)
    expect(await runQueueOnce({ transport: memoryTransport(), now: night })).toMatchObject({ sent: 1 })
  })

  test('an email tied to a date that would leave after its day is skipped', async () => {
    const anna = await person('Anna')
    const night = new Date('2026-12-01T21:30:00Z')
    const id = await queuedCampaign(anna, night)
    await adminDb
      .update(emailMessages)
      .set({ notAfter: new Date('2026-12-01T22:59:59Z') })
      .where(eq(emailMessages.id, id))
    expect(await runQueueOnce({ transport: memoryTransport(), now: night })).toMatchObject({ skipped: 1 })
    expect((await row(id)).skipReason).toMatch(/^Fuori dalla sua data/)
  })
})
