import type { SendEmailCommand } from '@aws-sdk/client-sesv2'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { and, desc, eq, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { campaigns, consents, contacts, emailMessages, emailSettings, emailSuppressions } from '@/db/schema'
import { resolveAudience } from '@/features/campaigns/audience'
import { checkSuspension, handleSesEvent } from '@/features/email/feedback'
import { runQueueOnce } from '@/features/email/queue'
import { memoryTransport, sesTransport } from '@/features/email/transport'
import { createTestAccount, createTestUser, resetDb, inSendWindow } from './helpers'

let accountId: string
let owner: string
let campaignId: string

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  owner = o.userId
  accountId = (await createTestAccount(o.userId, 'Pizzeria Da Lucia')).accountId
  const [c] = await adminDb
    .insert(campaigns)
    .values({ accountId, name: 'Promo', subject: 'Offerta', blocks: [], status: 'sent' })
    .returning({ id: campaigns.id })
  campaignId = c.id
})

async function sent(email: string, providerId: string) {
  const [p] = await adminDb
    .insert(contacts)
    .values({ accountId, firstName: email.split('@')[0], email })
    .returning({ id: contacts.id })
  await adminDb.insert(consents).values({ accountId, contactId: p.id, purpose: 'email_marketing', status: 'granted', source: 'x', noticeText: 'x' })
  const [m] = await adminDb
    .insert(emailMessages)
    .values({ accountId, campaignId, contactId: p.id, toEmail: email, kind: 'campaign', subject: 'Offerta', status: 'sent', providerId, sentAt: new Date() })
    .returning({ id: emailMessages.id })
  return { contactId: p.id, messageId: m.id }
}

const status = async (id: string) => (await adminDb.select().from(emailMessages).where(eq(emailMessages.id, id)))[0].status
const bounce = (providerId: string, email: string, bounceType: 'Permanent' | 'Transient') => ({
  eventType: 'Bounce',
  mail: { messageId: providerId },
  bounce: { bounceType, bouncedRecipients: [{ emailAddress: email }] },
})

describe('notifications from Amazon SES', () => {
  test('delivered', async () => {
    const { messageId } = await sent('anna@example.com', 'ses-1')
    await handleSesEvent({ eventType: 'Delivery', mail: { messageId: 'ses-1' } })
    expect(await status(messageId)).toBe('delivered')
  })

  test('a permanent bounce blocks the address for every business', async () => {
    const { messageId } = await sent('Rimbalzo@Example.com', 'ses-2')
    await handleSesEvent(bounce('ses-2', 'Rimbalzo@Example.com', 'Permanent'))
    expect(await status(messageId)).toBe('bounced')
    expect(await adminDb.select().from(emailSuppressions)).toMatchObject([{ email: 'rimbalzo@example.com', reason: 'hard_bounce' }])

    // another business, the same address: left out as blocked
    const o2 = await createTestUser()
    const other = (await createTestAccount(o2.userId)).accountId
    const [p] = await adminDb
      .insert(contacts)
      .values({ accountId: other, firstName: 'Rita', email: 'rimbalzo@example.com', address: { city: 'Cagliari' } })
      .returning({ id: contacts.id })
    await adminDb.insert(consents).values({ accountId: other, contactId: p.id, purpose: 'email_marketing', status: 'granted', source: 'x', noticeText: 'x' })
    const [seg] = await adminDb
      .execute<{ id: string }>(sql`insert into segments (account_id, name, object_type, kind) values (${other}, 'Tutti', 'contact', 'static') returning id`)
      .then(r => r as unknown as { id: string }[])
    await adminDb.execute(sql`insert into segment_members (segment_id, account_id, entity_id) values (${seg.id}, ${other}, ${p.id})`)
    const r = await withUserDb(o2.userId, tx =>
      resolveAudience(tx, other, { lists: [], segments: [seg.id], excludeLists: [], excludeSegments: [] }, new Date()),
    )
    expect(r.excluded.blocked).toBe(1)
  })

  test('a bounce blocks only the address of that email, whatever else the notification lists', async () => {
    const { messageId } = await sent('rimbalzo@example.com', 'ses-9')
    await handleSesEvent({
      eventType: 'Bounce',
      mail: { messageId: 'ses-9' },
      bounce: { bounceType: 'Permanent', bouncedRecipients: [{ emailAddress: 'rimbalzo@example.com' }, { emailAddress: 'innocente@example.com' }] },
    })
    expect(await status(messageId)).toBe('bounced')
    expect((await adminDb.select().from(emailSuppressions)).map(s => s.email)).toEqual(['rimbalzo@example.com'])
  })

  test('a bounce or a spam report about another address changes nothing', async () => {
    const { messageId, contactId } = await sent('anna@example.com', 'ses-10')
    await handleSesEvent(bounce('ses-10', 'altro@example.com', 'Permanent'))
    await handleSesEvent({
      eventType: 'Complaint',
      mail: { messageId: 'ses-10' },
      complaint: { complainedRecipients: [{ emailAddress: 'altro@example.com' }] },
    })
    expect(await status(messageId)).toBe('sent')
    expect(await adminDb.select().from(emailSuppressions)).toEqual([])
    const rows = await adminDb.select().from(consents).where(eq(consents.contactId, contactId))
    expect(rows.map(r => r.status)).toEqual(['granted'])
  })

  test('a temporary bounce blocks nothing', async () => {
    const { messageId } = await sent('piena@example.com', 'ses-3')
    await handleSesEvent(bounce('ses-3', 'piena@example.com', 'Transient'))
    expect(await status(messageId)).toBe('sent')
    expect(await adminDb.select().from(emailSuppressions)).toEqual([])
  })

  test('a spam report takes away the consent of the person', async () => {
    const { messageId, contactId } = await sent('anna@example.com', 'ses-4')
    await handleSesEvent({ eventType: 'Complaint', mail: { messageId: 'ses-4' }, complaint: { complainedRecipients: [{ emailAddress: 'anna@example.com' }] } })
    expect(await status(messageId)).toBe('complained')
    const [latest] = await adminDb
      .select()
      .from(consents)
      .where(and(eq(consents.contactId, contactId), eq(consents.purpose, 'email_marketing')))
      .orderBy(desc(consents.recordedAt))
    expect(latest).toMatchObject({ status: 'revoked', source: 'Segnalazione di spam' })
  })

  test('an event for an unknown email is ignored', async () => {
    await expect(handleSesEvent({ eventType: 'Delivery', mail: { messageId: 'non-esiste' } })).resolves.toBeUndefined()
  })
})

describe('suspension of a business that gets too many spam reports', () => {
  async function history(sentCount: number, complaints: number) {
    await adminDb.execute(sql`
      insert into email_messages (account_id, campaign_id, to_email, kind, subject, status, sent_at)
      select ${accountId}, ${campaignId}, 'p' || g || '@example.com', 'campaign', 'x',
             case when g <= ${complaints} then 'complained' else 'delivered' end, now() - interval '3 days'
      from generate_series(1, ${sentCount}) g`)
  }
  const alerts = () => adminDb.select().from(emailMessages).where(eq(emailMessages.kind, 'system'))
  afterEach(() => {
    delete process.env.ADMIN_ALERT_EMAIL
  })

  test('3 reports out of 600 (0.5%) suspend the business and alert Simone once', async () => {
    process.env.ADMIN_ALERT_EMAIL = 'simone@example.com'
    await history(600, 3)
    await checkSuspension(accountId)
    await checkSuspension(accountId)
    const [s] = await adminDb.select().from(emailSettings).where(eq(emailSettings.accountId, accountId))
    expect(s.suspendedAt).not.toBeNull()
    const a = await alerts()
    expect(a).toHaveLength(1)
    expect(a[0]).toMatchObject({ toEmail: 'simone@example.com', subject: 'Invii sospesi per Pizzeria Da Lucia' })
  })

  test('3 reports out of 2,000 (0.15%) do not', async () => {
    await history(2000, 3)
    await checkSuspension(accountId)
    const [s] = await adminDb.select().from(emailSettings).where(eq(emailSettings.accountId, accountId))
    expect(s?.suspendedAt ?? null).toBeNull()
  })
})

describe('sending through Amazon SES', () => {
  const saved = { ...process.env }
  afterEach(() => {
    process.env = { ...saved }
  })

  test('the raw email carries the one-click unsubscribe headers and the configuration set', async () => {
    process.env.SES_CONFIGURATION_SET = 'crm'
    const inputs: Record<string, unknown>[] = []
    const transport = sesTransport({
      send: async (cmd: SendEmailCommand) => (inputs.push(cmd.input as unknown as Record<string, unknown>), { MessageId: 'ses-xyz' }),
    })
    const r = await transport.send({
      from: '"Pizzeria" <pizzeria@invii.example.it>',
      replyTo: 'info@pizzeria.it',
      to: 'anna@example.com',
      subject: 'Offerta',
      html: '<p>Ciao</p>',
      text: 'Ciao',
      headers: { 'List-Unsubscribe': '<https://crm.example.it/api/email/unsubscribe/t>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    })
    expect(r.providerId).toBe('ses-xyz')
    expect(inputs[0]).toMatchObject({ ConfigurationSetName: 'crm', FromEmailAddress: '"Pizzeria" <pizzeria@invii.example.it>' })
    const raw = Buffer.from((inputs[0].Content as { Raw: { Data: Uint8Array } }).Raw.Data).toString('utf8')
    expect(raw).toContain('List-Unsubscribe: <https://crm.example.it/api/email/unsubscribe/t>')
    expect(raw).toContain('List-Unsubscribe-Post: List-Unsubscribe=One-Click')
    expect(raw).toContain('Reply-To: info@pizzeria.it')
  })

  test('in the trial phase only the addresses of the allowlist receive real emails', async () => {
    process.env.EMAIL_TRANSPORT = 'ses'
    process.env.EMAIL_TEST_ALLOWLIST = 'simone@example.com'
    for (const email of ['simone@example.com', 'cliente@example.com']) {
      const [p] = await adminDb.insert(contacts).values({ accountId, firstName: 'X', email }).returning({ id: contacts.id })
      await adminDb.insert(consents).values({ accountId, contactId: p.id, purpose: 'email_marketing', status: 'granted', source: 'x', noticeText: 'x' })
      await adminDb.insert(emailMessages).values({ accountId, campaignId, contactId: p.id, toEmail: email, kind: 'campaign', subject: 'x' })
    }
    const transport = memoryTransport()
    await runQueueOnce({ transport, now: inSendWindow() })
    expect(transport.sent.map(m => m.to)).toEqual(['simone@example.com'])
    const [skipped] = await adminDb.select().from(emailMessages).where(eq(emailMessages.toEmail, 'cliente@example.com'))
    expect(skipped).toMatchObject({ status: 'skipped', skipReason: expect.stringContaining('non in prova') })
    void owner
  })
})
