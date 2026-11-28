import { beforeEach, describe, expect, test } from 'vitest'
import { eq, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { campaigns, consents, contacts, emailMessages, emailSuppressions, type Audience } from '@/db/schema'
import { withUserDb } from '@/db/client'
import { resolveAudience } from '@/features/campaigns/audience'
import { cancelScheduledFor, sendCampaignFor, summaryFor } from '@/features/campaigns/send'
import { createCampaignFor, sendTestEmailFor, updateCampaignFor } from '@/features/campaigns/service'
import { dueWork, runQueueOnce } from '@/features/email/queue'
import { memoryTransport } from '@/features/email/transport'
import { createListFor, subscribeFor, unsubscribeFor } from '@/features/mailing-lists/service'
import { saveSegmentFor } from '@/features/segments/service'
import { saveTemplateFor } from '@/features/email/templates-saved'
import { grantFor, type PresetKey } from '@/features/members/permissions'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb, inSendWindow } from './helpers'

let owner: ServiceCtx
let accountId: string
const as: Partial<Record<PresetKey, ServiceCtx>> = {}
/** The sign-in address of each person: a test email goes only there (also checked by the database). */
const emailOf: Record<string, string> = {}

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  accountId = (await createTestAccount(o.userId, 'Pizzeria Da Lucia')).accountId
  owner = { userId: o.userId, accountId, role: grantFor('titolare') }
  emailOf.owner = o.email
  for (const preset of ['marketing', 'cassa'] as const) {
    const u = await createTestUser()
    await memberWithRole(accountId, u.userId, preset)
    as[preset] = { userId: u.userId, accountId, role: grantFor(preset) }
    emailOf[preset] = u.email
  }
})

const row = async (id: string) => (await adminDb.select().from(campaigns).where(eq(campaigns.id, id)))[0]

describe('drafts of campaigns', () => {
  test('a draft from a ready-made template takes its name and content', async () => {
    const r = await createCampaignFor(as.marketing!, { from: { templateKey: 'ristorazione-promozione' } })
    if (!r.ok) throw new Error(r.error)
    const c = await row(r.data.id)
    expect(c).toMatchObject({ status: 'draft', name: 'Promozione · Ristorazione', subject: 'Questa settimana da {{attivita}}' })
    expect((c.blocks as { type: string }[]).map(b => b.type)).toEqual(['logo', 'heading', 'text', 'button', 'footer'])
  })

  test('a draft from a template saved by the business', async () => {
    const t = await saveTemplateFor(owner, {
      name: 'Promo di novembre',
      category: 'promozione',
      content: { subject: 'Novembre', blocks: [{ id: 'f', type: 'footer' }] },
    })
    if (!t.ok) throw new Error(t.error)
    const r = await createCampaignFor(owner, { from: { templateId: t.data.id } })
    if (!r.ok) throw new Error(r.error)
    expect(await row(r.data.id)).toMatchObject({ name: 'Promo di novembre', subject: 'Novembre' })
  })

  test('an empty email', async () => {
    const r = await createCampaignFor(owner, { from: { blank: true } })
    if (!r.ok) throw new Error(r.error)
    expect(await row(r.data.id)).toMatchObject({ name: 'Nuova campagna', status: 'draft' })
  })

  test('the cash desk cannot create campaigns', async () => {
    expect(await createCampaignFor(as.cassa!, { from: { blank: true } })).toMatchObject({ ok: false, code: 'forbidden' })
  })

  test('saving cleans the text of the blocks and refuses an invalid email', async () => {
    const r = await createCampaignFor(owner, { from: { blank: true } })
    if (!r.ok) throw new Error(r.error)
    const content = { subject: 'Ciao', blocks: [{ id: 't', type: 'text' as const, html: '<p>Ciao<script>x</script></p>', align: 'left' as const }] }
    expect(await updateCampaignFor(owner, r.data.id, { name: 'Prova', content })).toMatchObject({ ok: true })
    expect(((await row(r.data.id)).blocks as { html: string }[])[0].html).toBe('<p>Ciao</p>')
    expect(await updateCampaignFor(owner, r.data.id, { content: { subject: '', blocks: [] } })).toMatchObject({ ok: false, code: 'invalid' })
  })

  test('only a draft can be changed', async () => {
    const r = await createCampaignFor(owner, { from: { blank: true } })
    if (!r.ok) throw new Error(r.error)
    await adminDb.update(campaigns).set({ status: 'sent' }).where(eq(campaigns.id, r.data.id))
    expect(await updateCampaignFor(owner, r.data.id, { name: 'Cambio' })).toMatchObject({ ok: false, code: 'conflict' })
  })
})

describe('test email', () => {
  const content = { subject: 'Offerta di novembre', blocks: [{ id: 'h', type: 'heading' as const, text: 'Ciao {{nome}}', align: 'left' as const }] }

  test('goes to the address of the person who asks, with "[Prova]" before the subject', async () => {
    expect(await sendTestEmailFor(as.marketing!, emailOf.marketing, content)).toMatchObject({ ok: true })
    const [m] = await adminDb.select().from(emailMessages).where(eq(emailMessages.kind, 'test'))
    expect(m).toMatchObject({ toEmail: emailOf.marketing, subject: '[Prova] Offerta di novembre', status: 'queued', contactId: null })
  })

  test('at most 10 an hour for each person', async () => {
    for (let i = 0; i < 10; i++) expect(await sendTestEmailFor(owner, emailOf.owner, content)).toMatchObject({ ok: true })
    expect(await sendTestEmailFor(owner, emailOf.owner, content)).toMatchObject({ ok: false, code: 'invalid' })
  })

  test('the cash desk cannot send test emails', async () => {
    expect(await sendTestEmailFor(as.cassa!, 'cassa@example.com', content)).toMatchObject({ ok: false, code: 'forbidden' })
  })
})

describe('audience, summary and sending', () => {
  let offerte: string
  let cagliari: string
  const people: Record<string, string> = {}

  async function person(name: string, opts: { consent?: 'granted' | 'revoked'; city?: string; deleted?: boolean } = {}) {
    const [p] = await adminDb
      .insert(contacts)
      .values({
        accountId,
        firstName: name,
        email: `${name.toLowerCase()}@example.com`,
        address: opts.city ? { city: opts.city } : {},
        deletedAt: opts.deleted ? new Date() : null,
      })
      .returning({ id: contacts.id })
    if (opts.consent)
      await adminDb.insert(consents).values({ accountId, contactId: p.id, purpose: 'email_marketing', status: opts.consent, source: 'x', noticeText: 'x' })
    people[name] = p.id
    return p.id
  }

  beforeEach(async () => {
    const l = await createListFor(owner, { name: 'Offerte' })
    if (!l.ok) throw new Error(l.error)
    offerte = l.data.id
    const s = await saveSegmentFor(owner, {
      name: 'Cagliari',
      objectType: 'contact',
      kind: 'dynamic',
      definition: { match: 'all', conditions: [{ field: 'address.city', op: 'eq', value: 'Cagliari' }] },
    })
    if (!s.ok) throw new Error(s.error)
    cagliari = s.data.id
    await person('Anna', { consent: 'granted', city: 'Cagliari' })
    await person('Bruno', { consent: 'granted', city: 'Cagliari' })
    await subscribeFor(owner, offerte, [people.Anna, people.Bruno], 'manual')
    await adminDb.insert(consents).values({ accountId, contactId: people.Bruno, purpose: 'email_marketing', status: 'revoked', source: 'x', noticeText: 'x' })
    await unsubscribeFor(owner, offerte, people.Anna)
  })

  const audience = (a: Partial<Audience>): Audience => ({ lists: [], segments: [], excludeLists: [], excludeSegments: [], ...a })
  const resolve = (a: Audience) => withUserDb(owner.userId, tx => resolveAudience(tx, accountId, a, new Date()))

  test('unsubscribed from "Offerte" but in the segment with consent: receives; consent revoked: nobody admits', async () => {
    const r = await resolve(audience({ lists: [offerte], segments: [cagliari] }))
    expect(r.recipients.map(x => [x.contactId, x.via])).toEqual([[people.Anna, 'segment']])
    expect(r.excluded.noConsent).toBe(1)
  })

  test('people in the trash and blocked addresses are left out', async () => {
    await person('Carla', { consent: 'granted', city: 'Cagliari', deleted: true })
    await person('Rita', { consent: 'granted', city: 'Cagliari' })
    await adminDb.insert(emailSuppressions).values({ email: 'rita@example.com', reason: 'hard_bounce' })
    const r = await resolve(audience({ segments: [cagliari] }))
    expect(r.recipients.map(x => x.contactId)).toEqual([people.Anna])
    expect(r.excluded).toMatchObject({ inTrash: 1, blocked: 1, noConsent: 1 })
  })

  async function campaignTo(a: Audience) {
    const r = await createCampaignFor(owner, { from: { blank: true } })
    if (!r.ok) throw new Error(r.error)
    await updateCampaignFor(owner, r.data.id, { audience: a })
    return r.data.id
  }

  test('only with the permission to send, and only after the summary', async () => {
    const id = await campaignTo(audience({ segments: [cagliari] }))
    expect(await sendCampaignFor(owner, id, { at: 'now' }, 'non-valido')).toMatchObject({ ok: false, code: 'invalid' })
    const s = await summaryFor(owner, id)
    if (!s.ok) throw new Error(s.error)
    const editOnly: ServiceCtx = { ...as.marketing!, role: { ...as.marketing!.role, preset: null, permissions: { campaigns: ['view', 'edit'] } } }
    expect(await sendCampaignFor(editOnly, id, { at: 'now' }, s.data.token)).toMatchObject({ ok: false, code: 'forbidden' })
    expect(await sendCampaignFor(owner, id, { at: 'now' }, s.data.token)).toMatchObject({ ok: true })
    expect(await row(id)).toMatchObject({ status: 'scheduled', sentBy: owner.userId })
  })

  test('the collaborator can send, as before the roles', async () => {
    const u = await createTestUser()
    await memberWithRole(accountId, u.userId, 'collaboratore')
    const collab: ServiceCtx = { userId: u.userId, accountId, role: grantFor('collaboratore') }
    const id = await campaignTo(audience({ segments: [cagliari] }))
    const s = await summaryFor(collab, id)
    if (!s.ok) throw new Error(s.error)
    expect(await sendCampaignFor(collab, id, { at: 'now' }, s.data.token)).toMatchObject({ ok: true })
  })

  test('a change after the summary makes the summary to be seen again', async () => {
    const id = await campaignTo(audience({ segments: [cagliari] }))
    const s = await summaryFor(owner, id)
    if (!s.ok) throw new Error(s.error)
    await updateCampaignFor(owner, id, { content: { subject: 'Un altro oggetto', blocks: [{ id: 'f', type: 'footer' }] } })
    expect(await sendCampaignFor(owner, id, { at: 'now' }, s.data.token)).toMatchObject({ ok: false, code: 'invalid' })
  })

  test('scheduled at 10:00 in Rome on 29 March 2026 leaves at 08:00 UTC', async () => {
    const id = await campaignTo(audience({ segments: [cagliari] }))
    const s = await summaryFor(owner, id)
    if (!s.ok) throw new Error(s.error)
    expect(await sendCampaignFor(owner, id, { at: '2026-03-29T10:00' }, s.data.token, new Date('2026-03-01T09:00:00Z'))).toMatchObject({ ok: true })
    expect((await row(id)).scheduledAt?.toISOString()).toBe('2026-03-29T08:00:00.000Z')
  })

  test('the worker queues each person once, sends, and the campaign becomes "sent"', async () => {
    await person('Carlo', { consent: 'granted', city: 'Cagliari' })
    await person('Dora', { consent: 'granted', city: 'Cagliari' })
    const id = await campaignTo(audience({ segments: [cagliari] }))
    const s = await summaryFor(owner, id)
    if (!s.ok) throw new Error(s.error)
    await sendCampaignFor(owner, id, { at: 'now' }, s.data.token)
    const now = inSendWindow(new Date(Date.now() + 1000))
    await dueWork(now)
    await dueWork(now)
    const queued = await adminDb.select().from(emailMessages).where(eq(emailMessages.campaignId, id))
    expect(queued).toHaveLength(3)
    const transport = memoryTransport()
    await runQueueOnce({ transport, now })
    await dueWork(now)
    expect(transport.sent).toHaveLength(3)
    expect(transport.sent.every(m => m.headers['List-Unsubscribe'])).toBe(true)
    expect(await row(id)).toMatchObject({ status: 'sent', sentAt: expect.any(Date) })
  })

  test('a scheduled campaign goes back to draft when cancelled, and the worker leaves it alone', async () => {
    const id = await campaignTo(audience({ segments: [cagliari] }))
    const s = await summaryFor(owner, id)
    if (!s.ok) throw new Error(s.error)
    await sendCampaignFor(owner, id, { at: 'now' }, s.data.token)
    expect(await cancelScheduledFor(owner, id)).toMatchObject({ ok: true })
    await dueWork(new Date(Date.now() + 1000))
    expect(await row(id)).toMatchObject({ status: 'draft' })
    expect(await adminDb.select().from(emailMessages).where(eq(emailMessages.campaignId, id))).toEqual([])
  })

  test('speed: 25,000 subscribers and a segment on the same people resolve in less than 2 seconds', async () => {
    await adminDb.execute(sql`
      insert into contacts (account_id, first_name, email, address)
      select ${accountId}, 'P' || g, 'p' || g || '@example.com', '{"city":"Cagliari"}'::jsonb from generate_series(1, 25000) g`)
    await adminDb.execute(sql`
      insert into consents (account_id, contact_id, purpose, status, source, notice_text)
      select ${accountId}, id, 'email_marketing', 'granted', 'x', 'x' from contacts where account_id = ${accountId} and first_name like 'P%'`)
    await adminDb.execute(sql`
      insert into list_subscriptions (account_id, list_id, contact_id, status, source)
      select ${accountId}, ${offerte}, id, 'subscribed', 'import' from contacts where account_id = ${accountId} and first_name like 'P%'`)
    const started = Date.now()
    const r = await resolve(audience({ lists: [offerte], segments: [cagliari] }))
    expect(Date.now() - started).toBeLessThan(2000)
    expect(r.recipients.length).toBe(25001)
  })
})
