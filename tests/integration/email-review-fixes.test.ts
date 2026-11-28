// Fixes from the final review of tappa 4: each test reproduces one finding.
import { beforeEach, describe, expect, test } from 'vitest'
import { eq, sql, type SQL } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { campaigns, consents, contacts, emailMessages, emailSettings, listSubscriptions, mailingLists, orders, segments } from '@/db/schema'
import { campaignReport } from '@/features/campaigns/report'
import { processDueCampaigns, summaryFor } from '@/features/campaigns/send'
import { grantFor } from '@/features/members/permissions'
import { runQueueOnce } from '@/features/email/queue'
import { memoryTransport } from '@/features/email/transport'
import { signToken } from '@/features/email/tokens'
import { oneClickUnsubscribe } from '@/features/email/unsubscribe'
import { currentConsentStatus } from '@/features/gdpr/consents'
import { withMailDb, withUserDb } from '@/db/client'
import { syncLinkedLists } from '@/features/mailing-lists/service'
import { createTestAccount, createTestUser, memberWithRole, resetDb, inSendWindow } from './helpers'

let accountId: string

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  accountId = (await createTestAccount(o.userId)).accountId
})

async function person(account: string, name: string) {
  const email = `${name.toLowerCase()}@example.com`
  const [p] = await adminDb.insert(contacts).values({ accountId: account, firstName: name, email }).returning({ id: contacts.id })
  await adminDb.insert(consents).values({ accountId: account, contactId: p.id, purpose: 'email_marketing', status: 'granted', source: 'x', noticeText: 'x' })
  return { id: p.id, email }
}

/** A segment whose condition uses a custom field that no longer exists. */
async function brokenSegment(account: string) {
  const [s] = await adminDb
    .insert(segments)
    .values({
      accountId: account,
      name: 'Zona Cagliari',
      objectType: 'contact',
      kind: 'dynamic',
      definition: { match: 'all', conditions: [{ field: 'custom.zona', op: 'eq', value: 'Cagliari' }] },
    })
    .returning({ id: segments.id })
  return s.id
}

describe('C1: one broken campaign does not stop the emails of everyone', () => {
  test('the broken campaign goes back to draft with the reason; the other business sends', async () => {
    const broken = await brokenSegment(accountId)
    const [bad] = await adminDb
      .insert(campaigns)
      .values({
        accountId,
        name: 'Rotta',
        subject: 'x',
        blocks: [],
        status: 'scheduled',
        scheduledAt: new Date(Date.now() - 60_000),
        audience: { lists: [], segments: [broken], excludeLists: [], excludeSegments: [] },
      })
      .returning({ id: campaigns.id })

    const o2 = await createTestUser()
    const other = (await createTestAccount(o2.userId)).accountId
    const anna = await person(other, 'Anna')
    const [list] = await adminDb.insert(mailingLists).values({ accountId: other, name: 'Newsletter' }).returning({ id: mailingLists.id })
    await adminDb.insert(listSubscriptions).values({ accountId: other, listId: list.id, contactId: anna.id, status: 'subscribed', source: 'manual' })
    const [good] = await adminDb
      .insert(campaigns)
      .values({
        accountId: other,
        name: 'Buona',
        subject: 'Ciao',
        blocks: [],
        status: 'scheduled',
        scheduledAt: new Date(Date.now() - 60_000),
        audience: { lists: [list.id], segments: [], excludeLists: [], excludeSegments: [] },
      })
      .returning({ id: campaigns.id })

    await processDueCampaigns(new Date())
    const [b] = await adminDb.select().from(campaigns).where(eq(campaigns.id, bad.id))
    expect(b).toMatchObject({ status: 'draft' })
    expect(b.sendError).toContain('Campo non filtrabile')
    const [g] = await adminDb.select().from(campaigns).where(eq(campaigns.id, good.id))
    expect(g.status).toBe('sending')
    const transport = memoryTransport()
    await runQueueOnce({ transport, now: inSendWindow() })
    expect(transport.sent.map(m => m.to)).toEqual([anna.email])
  })

  test('a broken linked list is skipped, the others keep syncing', async () => {
    const broken = await brokenSegment(accountId)
    await adminDb.insert(mailingLists).values({ accountId, name: 'Rotta', segmentId: broken })
    const bruno = await person(accountId, 'Bruno')
    const [ok] = await adminDb.insert(segments).values({ accountId, name: 'Tutti', objectType: 'contact', kind: 'static' }).returning({ id: segments.id })
    await adminDb.execute(sqlInsertMember(ok.id, bruno.id))
    const [list] = await adminDb.insert(mailingLists).values({ accountId, name: 'Buona', segmentId: ok.id }).returning({ id: mailingLists.id })
    await expect(syncLinkedLists()).resolves.toBe(1)
    expect(await adminDb.select().from(listSubscriptions).where(eq(listSubscriptions.listId, list.id))).toHaveLength(1)
  })
})

const sqlInsertMember = (segmentId: string, contactId: string) =>
  sql`insert into segment_members (segment_id, account_id, entity_id) values (${segmentId}, ${accountId}, ${contactId})`

describe('I1: who withdrew while the email waited in the queue does not get it', () => {
  async function queued(via: 'list' | 'segment') {
    const anna = await person(accountId, 'Anna')
    const [list] = await adminDb.insert(mailingLists).values({ accountId, name: 'Newsletter' }).returning({ id: mailingLists.id })
    await adminDb.insert(listSubscriptions).values({ accountId, listId: list.id, contactId: anna.id, status: 'subscribed', source: 'manual' })
    const [c] = await adminDb
      .insert(campaigns)
      .values({
        accountId,
        name: 'Promo',
        subject: 'Offerta',
        blocks: [],
        status: 'sending',
        audience: { lists: [list.id], segments: [], excludeLists: [], excludeSegments: [] },
      })
      .returning({ id: campaigns.id })
    const [m] = await adminDb
      .insert(emailMessages)
      .values({ accountId, campaignId: c.id, contactId: anna.id, toEmail: anna.email, kind: 'campaign', subject: 'Offerta', via })
      .returning({ id: emailMessages.id })
    return { anna, list: list.id, message: m.id }
  }
  const outcome = async (id: string) => (await adminDb.select().from(emailMessages).where(eq(emailMessages.id, id)))[0]

  test('left the list', async () => {
    const q = await queued('list')
    await adminDb.update(listSubscriptions).set({ status: 'unsubscribed' }).where(eq(listSubscriptions.contactId, q.anna.id))
    const transport = memoryTransport()
    await runQueueOnce({ transport, now: inSendWindow() })
    expect(transport.sent).toEqual([])
    expect(await outcome(q.message)).toMatchObject({ status: 'skipped', skipReason: expect.stringContaining('lista') })
  })

  test('took back the consent', async () => {
    const q = await queued('segment')
    await adminDb.insert(consents).values({ accountId, contactId: q.anna.id, purpose: 'email_marketing', status: 'revoked', source: 'x', noticeText: 'x' })
    await runQueueOnce({ transport: memoryTransport(), now: inSendWindow() })
    expect(await outcome(q.message)).toMatchObject({ status: 'skipped', skipReason: expect.stringContaining('consenso') })
  })

  test('moved to the trash, or changed address', async () => {
    const q = await queued('segment')
    await adminDb.update(contacts).set({ deletedAt: new Date() }).where(eq(contacts.id, q.anna.id))
    await runQueueOnce({ transport: memoryTransport(), now: inSendWindow() })
    expect(await outcome(q.message)).toMatchObject({ status: 'skipped' })

    await resetDb()
    const o = await createTestUser()
    accountId = (await createTestAccount(o.userId)).accountId
    const r = await queued('segment')
    await adminDb.update(contacts).set({ email: 'nuova@example.com' }).where(eq(contacts.id, r.anna.id))
    const transport = memoryTransport()
    await runQueueOnce({ transport, now: inSendWindow() })
    expect(transport.sent).toEqual([])
    expect(await outcome(r.message)).toMatchObject({ status: 'skipped', skipReason: expect.stringContaining('indirizzo') })
  })

  test('still subscribed, with consent: it leaves', async () => {
    const q = await queued('list')
    const transport = memoryTransport()
    await runQueueOnce({ transport, now: inSendWindow() })
    expect(transport.sent.map(m => m.to)).toEqual([q.anna.email])
  })

  test('I2: one-click from an email reached through a segment stops every promotional email', async () => {
    const q = await queued('segment')
    expect(await oneClickUnsubscribe(signToken({ m: q.message, p: 'u' }))).toMatchObject({ ok: true })
    const status = await withMailDb(accountId, tx => currentConsentStatus(tx, accountId, q.anna.id, 'email_marketing'))
    expect(status).toBe('revoked')
  })
})

describe('I3: the summary counts the same people the send will reach', () => {
  test('marketing (no orders.view) sees the people of a segment on spending', async () => {
    const anna = await person(accountId, 'Anna')
    await adminDb
      .insert(orders)
      .values({ accountId, contactId: anna.id, channel: 'banco', status: 'completed', totalCents: 60_000, paidCents: 60_000, orderedAt: new Date() })
    const [s] = await adminDb
      .insert(segments)
      .values({
        accountId,
        name: 'Spesa alta',
        objectType: 'contact',
        kind: 'dynamic',
        definition: { match: 'all', conditions: [{ field: 'orders.total_12m', op: 'gt', value: 500 }] },
      })
      .returning({ id: segments.id })
    const [c] = await adminDb
      .insert(campaigns)
      .values({ accountId, name: 'Vip', subject: 'x', blocks: [], audience: { lists: [], segments: [s.id], excludeLists: [], excludeSegments: [] } })
      .returning({ id: campaigns.id })
    const u = await createTestUser()
    await memberWithRole(accountId, u.userId, 'marketing')
    const r = await summaryFor({ userId: u.userId, accountId, role: grantFor('marketing') }, c.id)
    if (!r.ok) throw new Error(r.error)
    expect(r.data.recipients).toBe(1)
  })
})

describe('I4: the rules hold in the database too, not only in the services', () => {
  /** Runs one statement as the user (the Data API would do the same with their token). */
  const asUser = (userId: string, q: ReturnType<typeof sql>) => withUserDb(userId, tx => tx.execute(q))
  let owner: string
  beforeEach(async () => {
    const [m] = await adminDb
      .execute<{ user_id: string }>(sql`select user_id from memberships where account_id = ${accountId} limit 1`)
      .then(r => r as unknown as { user_id: string }[])
    owner = m.user_id
  })

  test('a suspension cannot be lifted by deleting the settings, nor the ramp-up skipped', async () => {
    await adminDb.insert(emailSettings).values({ accountId, suspendedAt: new Date(), suspendedReason: 'spam', firstSendAt: new Date() })
    await expect(asUser(owner, sql`delete from email_settings where account_id = ${accountId}`)).rejects.toThrow()
    await expect(asUser(owner, sql`update email_settings set first_send_at = '2020-01-01' where account_id = ${accountId}`)).rejects.toThrow()
    await expect(asUser(owner, sql`update email_settings set primary_color = '#112233' where account_id = ${accountId}`)).resolves.toBeDefined()
  })

  test('without "send" a campaign cannot be scheduled, and a scheduled one cannot be changed', async () => {
    const u = await createTestUser()
    await adminDb.execute(
      sql`insert into roles (account_id, name, permissions) values (${accountId}, 'Bozze', ${JSON.stringify({ campaigns: ['view', 'edit'] })}::jsonb)`,
    )
    await adminDb.execute(
      sql`insert into memberships (account_id, user_id, role_id) select ${accountId}, ${u.userId}, id from roles where account_id = ${accountId} and name = 'Bozze'`,
    )
    const [c] = await adminDb.insert(campaigns).values({ accountId, name: 'Bozza', subject: 'x', blocks: [] }).returning({ id: campaigns.id })
    await expect(asUser(u.userId, sql`update campaigns set status = 'scheduled', scheduled_at = now() where id = ${c.id}`)).rejects.toThrow()
    await expect(
      asUser(
        u.userId,
        sql`insert into campaigns (account_id, name, subject, blocks, status, scheduled_at) values (${accountId}, 'Furba', 'x', '[]', 'scheduled', now())`,
      ),
    ).rejects.toThrow()
    await expect(asUser(u.userId, sql`update campaigns set name = 'Bozza 2' where id = ${c.id}`)).resolves.toBeDefined()
    await adminDb
      .update(campaigns)
      .set({ status: 'scheduled', scheduledAt: new Date(Date.now() + 3_600_000) })
      .where(eq(campaigns.id, c.id))
    await expect(asUser(owner, sql`update campaigns set blocks = '[{"id":"x","type":"divider"}]' where id = ${c.id}`)).rejects.toThrow()
  })

  test('a user can queue only a test to their own address and a single email to the address of the contact', async () => {
    const anna = await person(accountId, 'Anna')
    const insert = (values: SQL) =>
      asUser(owner, sql`insert into email_messages (account_id, contact_id, to_email, kind, subject, status, created_by, campaign_id) values ${values}`)
    await expect(insert(sql`(${accountId}, ${anna.id}, 'altro@example.com', 'single', 'x', 'queued', ${owner}, null)`)).rejects.toThrow()
    await expect(insert(sql`(${accountId}, null, 'chiunque@example.com', 'test', 'x', 'queued', ${owner}, null)`)).rejects.toThrow()
    await expect(insert(sql`(${accountId}, ${anna.id}, ${anna.email}, 'single', 'x', 'sent', ${owner}, null)`)).rejects.toThrow()
    await expect(insert(sql`(${accountId}, ${anna.id}, ${anna.email}, 'single', 'x', 'queued', ${owner}, null)`)).resolves.toBeDefined()
    await adminDb
      .insert(emailMessages)
      .values(
        Array.from({ length: 50 }, () => ({ accountId, contactId: anna.id, toEmail: anna.email, kind: 'single' as const, subject: 'x', createdBy: owner })),
      )
    await expect(insert(sql`(${accountId}, ${anna.id}, ${anna.email}, 'single', 'x', 'queued', ${owner}, null)`)).rejects.toThrow()
  })

  test('who left a list does not come back through the database', async () => {
    const anna = await person(accountId, 'Anna')
    const [list] = await adminDb.insert(mailingLists).values({ accountId, name: 'Newsletter' }).returning({ id: mailingLists.id })
    await adminDb.insert(listSubscriptions).values({ accountId, listId: list.id, contactId: anna.id, status: 'unsubscribed', source: 'manual' })
    await expect(asUser(owner, sql`update list_subscriptions set status = 'subscribed' where contact_id = ${anna.id}`)).rejects.toThrow()
  })
})

describe('I5: a click after the order does not take the sale away', () => {
  test('click on Monday, order on Tuesday, click again on Thursday: the order stays with the campaign', async () => {
    const mario = await person(accountId, 'Mario')
    const [c] = await adminDb.insert(campaigns).values({ accountId, name: 'Promo', subject: 'x', blocks: [], status: 'sent' }).returning({ id: campaigns.id })
    const monday = new Date('2026-11-02T10:00:00Z')
    const thursday = new Date('2026-11-05T10:00:00Z')
    await adminDb.insert(emailMessages).values({
      accountId,
      campaignId: c.id,
      contactId: mario.id,
      toEmail: mario.email,
      kind: 'campaign',
      subject: 'x',
      status: 'delivered',
      clicks: 2,
      firstClickAt: monday,
      lastClickAt: thursday,
    })
    await adminDb
      .insert(orders)
      .values({
        accountId,
        contactId: mario.id,
        channel: 'banco',
        status: 'completed',
        totalCents: 4200,
        paidCents: 4200,
        orderedAt: new Date('2026-11-03T10:00:00Z'),
      })
    const [{ user_id }] = await adminDb
      .execute<{ user_id: string }>(sql`select user_id from memberships where account_id = ${accountId} limit 1`)
      .then(r => r as unknown as { user_id: string }[])
    const r = await withUserDb(user_id, tx => campaignReport(tx, accountId, c.id, grantFor('titolare')))
    expect(r.sales).toEqual({ orders: 1, totalCents: 4200 })
  })
})
