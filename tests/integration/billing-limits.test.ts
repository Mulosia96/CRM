import { grantFor } from '@/features/members/permissions'
import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import {
  automationRunsState,
  automations,
  campaigns,
  consents,
  contacts,
  heldSiteRequests,
  listSubscriptions,
  mailingLists,
  notifications,
  subscriptions,
} from '@/db/schema'
import { activationSummaryFor, resumeFor } from '@/features/automations/activate'
import { createAutomationFor } from '@/features/automations/service'
import { warnLimits } from '@/features/billing/daily'
import { fakeCheckout, fakePortal } from '@/features/billing/fake'
import { importHeldFor } from '@/features/billing/held'
import { checkLimit } from '@/features/billing/limits'
import { usageOf } from '@/features/billing/usage'
import { processDueCampaigns } from '@/features/campaigns/send'
import { createCompanyFor } from '@/features/companies/service'
import { createContactFor } from '@/features/contacts/service'
import { mergeContactsFor } from '@/features/contacts/merge'
import { siteUpsertContact } from '@/features/site-api/contacts'
import { withSite } from '@/features/site-api/http'
import { createSiteKeyFor } from '@/features/sites/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb, testVat } from './helpers'

let ctx: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
})

const limits = (l: Record<string, unknown>) => adminDb.update(subscriptions).set({ customLimits: l }).where(eq(subscriptions.accountId, ctx.accountId))

describe('plan limits', () => {
  test('people and companies count together; the bin and merged duplicates do not count', async () => {
    await limits({ contacts: 3 })
    const a = await createContactFor(ctx, { firstName: 'Anna', email: 'anna@example.com' })
    const b = await createContactFor(ctx, { firstName: 'Anna', email: 'anna2@example.com', force: true })
    expect((await createCompanyFor(ctx, { name: 'Pinna srl', vatNumber: testVat(9) })).ok).toBe(true)
    const refused = await createContactFor(ctx, { firstName: 'Bruno' })
    expect(refused).toMatchObject({ ok: false, code: 'limit_reached', error: expect.stringContaining('3 contatti') })
    if (!a.ok || !b.ok) throw new Error('setup')
    expect((await mergeContactsFor(ctx, a.data.id, b.data.id)).ok).toBe(true)
    expect((await usageOf(ctx.accountId)).contacts).toBe(2)
    expect((await createContactFor(ctx, { firstName: 'Bruno' })).ok).toBe(true)
  })

  test('users and imports are checked before starting', async () => {
    await limits({ users: 1, contacts: 10 })
    expect(await checkLimit(ctx.accountId, 'users')).toMatchObject({ ok: false, code: 'limit_reached' })
    expect(await checkLimit(ctx.accountId, 'contacts', 10)).toBeNull()
    expect(await checkLimit(ctx.accountId, 'contacts', 11)).toMatchObject({ error: expect.stringContaining('Puoi aggiungere ancora 10 contatti') })
  })

  test('a site over the limit gets 403 and its request waits; "Importa ora" brings it in when there is room', async () => {
    await limits({ contacts: 0 })
    const k = await createSiteKeyFor(ctx, 'Sito')
    if (!k.ok) throw new Error(k.error)
    const req = new Request('http://localhost/api/v1/contacts', {
      method: 'POST',
      headers: { authorization: `Bearer ${k.data.key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Carla Pinna', email: 'carla@example.com' }),
    })
    const res = await withSite(req, (site, body) => siteUpsertContact(site, body), 200, { kind: 'contact' })
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ code: 'limit_reached' })
    expect(await adminDb.select().from(contacts).where(eq(contacts.accountId, ctx.accountId))).toHaveLength(0)
    expect(await importHeldFor(ctx)).toMatchObject({ ok: false, code: 'limit_reached' })
    await limits({ contacts: 10 })
    expect(await importHeldFor(ctx)).toMatchObject({ ok: true, data: { imported: 1, refused: 0, left: 0 } })
    const [c] = await adminDb.select().from(contacts).where(eq(contacts.accountId, ctx.accountId))
    expect(c).toMatchObject({ email: 'carla@example.com' })
    expect(await adminDb.select().from(heldSiteRequests)).toHaveLength(0)
  })

  test('a campaign scheduled before the change to Base respects the limit when it leaves', async () => {
    await limits({ emailsMonth: 0 })
    const [list] = await adminDb.insert(mailingLists).values({ accountId: ctx.accountId, name: 'Newsletter' }).returning()
    const [anna] = await adminDb.insert(contacts).values({ accountId: ctx.accountId, firstName: 'Anna', email: 'anna@example.com' }).returning()
    await adminDb
      .insert(consents)
      .values({ accountId: ctx.accountId, contactId: anna.id, purpose: 'email_marketing', status: 'granted', source: 'x', noticeText: 'x' })
    await adminDb.insert(listSubscriptions).values({ accountId: ctx.accountId, listId: list.id, contactId: anna.id, status: 'subscribed', source: 'manual' })
    const [camp] = await adminDb
      .insert(campaigns)
      .values({
        accountId: ctx.accountId,
        name: 'Promo',
        subject: 'Ciao',
        status: 'scheduled',
        scheduledAt: new Date(Date.now() - 1000),
        blocks: [],
        audience: { lists: [list.id], segments: [], excludeLists: [], excludeSegments: [] },
      })
      .returning({ id: campaigns.id })
    await processDueCampaigns(new Date())
    const [after] = await adminDb.select().from(campaigns).where(eq(campaigns.id, camp.id))
    expect(after).toMatchObject({ status: 'draft', sendError: expect.stringContaining('email del mese') })
  })

  test('on Base the automations switched on pause and cannot be switched on again', async () => {
    await fakeCheckout(ctx.accountId, 'pro', 'month', 'card')
    const r = await createAutomationFor(ctx, { templateKey: 'compleanno' })
    if (!r.ok) throw new Error(r.error)
    await adminDb.update(automations).set({ status: 'active' }).where(eq(automations.id, r.data.id))
    await fakePortal(ctx.accountId, { kind: 'change', plan: 'base', period: 'month' })
    expect((await adminDb.select().from(automations).where(eq(automations.id, r.data.id)))[0].status).toBe('paused')
    expect(await resumeFor(ctx, r.data.id)).toMatchObject({ ok: false, error: expect.stringContaining('piano Pro') })
    expect(await activationSummaryFor(ctx, r.data.id)).toMatchObject({ ok: false, code: 'limit_reached' })
  })

  test('the owner is told at 80% and at 100%, once per month', async () => {
    await limits({ contacts: 5 })
    for (const n of ['A', 'B', 'C', 'D']) await adminDb.insert(contacts).values({ accountId: ctx.accountId, firstName: n })
    const now = new Date()
    expect(await warnLimits(now)).toBe(1)
    expect(await warnLimits(now)).toBe(0)
    await adminDb.insert(contacts).values({ accountId: ctx.accountId, firstName: 'E' })
    expect(await warnLimits(now)).toBe(1)
    const titles = (await adminDb.select().from(notifications).where(eq(notifications.accountId, ctx.accountId))).map(n => n.title)
    expect(titles).toEqual([expect.stringContaining('80%'), expect.stringContaining('raggiunto il limite di contatti')])
    await adminDb.delete(automationRunsState)
  })
})
