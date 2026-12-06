import { beforeEach, describe, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { accounts, automationEmails, automations, forms, landingPages, pageVisits, subscriptions } from '@/db/schema'
import { formsOf } from '@/features/landing/blocks'
import { createPageFor, deletePageFor, getPage, pageStats, publicPage, publishFor, recordVisit, saveDraftFor, switchOffFor } from '@/features/landing/service'
import { grantFor, type PresetKey } from '@/features/members/permissions'
import { runReport } from '@/features/reports/run'
import { submitForm } from '@/features/sites/forms'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

// Tappa 13: landing pages from a template to the public link, the limits of the plan, the visits without people
// and the separation between businesses.

let owner: ServiceCtx
let accountId: string

async function pageFromTemplate(name: string, ctx = owner) {
  const r = await createPageFor(ctx, { name, template: 'contatti' })
  if (!r.ok) throw new Error(r.error)
  return r.data.id
}
const page = (id: string, ctx = owner) => withUserDb(ctx.userId, tx => getPage(tx, ctx.accountId, id))
const privacyForAll = (account = accountId) => adminDb.update(forms).set({ privacyUrl: 'https://esempio.it/privacy' }).where(eq(forms.accountId, account))
async function member(preset: PresetKey): Promise<ServiceCtx> {
  const u = await createTestUser()
  await memberWithRole(accountId, u.userId, preset)
  return { userId: u.userId, accountId, role: grantFor(preset) }
}

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  accountId = (await createTestAccount(u.userId, 'Pizzeria Da Lucia')).accountId
  owner = { userId: u.userId, accountId, role: grantFor('titolare') }
})

describe('from a template to the public link', () => {
  test('the template makes its form; the privacy link is required before publishing; the draft stays private', async () => {
    const id = await pageFromTemplate('Promo di Natale')
    const p = await page(id)
    expect(p).toMatchObject({ slug: 'promo-di-natale', status: 'draft' })
    expect(formsOf(p!.draft)).toHaveLength(1)

    const noPrivacy = await publishFor(owner, id)
    expect(noPrivacy).toMatchObject({ ok: false, error: expect.stringContaining('informativa privacy') })
    await privacyForAll()
    const r = await publishFor(owner, id)
    expect(r).toMatchObject({ ok: true, data: { url: '/p/pizzeria-da-lucia/promo-di-natale' } })

    // A change to the draft is not online until "Pubblica le modifiche".
    const draft = structuredClone(p!.draft)
    draft.meta.title = 'Titolo nuovo'
    expect(await saveDraftFor(owner, id, { name: 'Promo di Natale', slug: 'promo-di-natale', draft })).toMatchObject({ ok: true })
    expect((await publicPage('pizzeria-da-lucia', 'promo-di-natale'))?.content?.meta.title).toBe('Promo di Natale')
    await publishFor(owner, id)
    expect((await publicPage('pizzeria-da-lucia', 'promo-di-natale'))?.content?.meta.title).toBe('Titolo nuovo')

    // The name in the link is locked while the page is online; switched off, the link says so.
    expect((await saveDraftFor(owner, id, { name: 'Promo di Natale', slug: 'altro-nome', draft })).ok).toBe(false)
    expect((await page(id))?.slug).toBe('promo-di-natale')
    expect(await switchOffFor(owner, id)).toMatchObject({ ok: true })
    expect(await publicPage('pizzeria-da-lucia', 'promo-di-natale')).toMatchObject({ status: 'off', content: null })
  })

  test('a draft does not exist for visitors; two pages with the same name get different links', async () => {
    const a = await pageFromTemplate('Saldi')
    const b = await pageFromTemplate('Saldi')
    expect((await page(b))?.slug).toBe('saldi-2')
    await privacyForAll()
    await publishFor(owner, a)
    expect(await publicPage('pizzeria-da-lucia', 'saldi-2')).toBeNull()
    expect(await publicPage('pizzeria-da-lucia', 'saldi')).toMatchObject({ id: a, brand: { name: 'Pizzeria Da Lucia' } })
  })

  test('a form switched off stops the publishing', async () => {
    const id = await pageFromTemplate('Contatti')
    await privacyForAll()
    await adminDb.update(forms).set({ active: false }).where(eq(forms.accountId, accountId))
    expect(await publishFor(owner, id)).toMatchObject({ ok: false, error: expect.stringContaining('spento') })
  })
})

describe('who may publish, and the plan', () => {
  test('editing without "send" cannot publish; Marketing can', async () => {
    const id = await pageFromTemplate('Evento')
    await privacyForAll()
    const editor: ServiceCtx = {
      ...owner,
      role: { ...owner.role, owner: false, preset: null, permissions: { ...owner.role.permissions, sites: ['view', 'edit'] } },
    }
    expect(await publishFor(editor, id)).toMatchObject({ ok: false, code: 'forbidden' })
    const helper = await member('collaboratore')
    expect((await publishFor(helper, id)).ok).toBe(false)
    const marketing = await member('marketing')
    expect(await publishFor(marketing, id)).toMatchObject({ ok: true })
  })

  test('Base keeps 3 pages online, Pro has no limit; a read-only CRM publishes nothing', async () => {
    await adminDb.update(subscriptions).set({ planKey: 'base', status: 'active' }).where(eq(subscriptions.accountId, accountId))
    const ids = [await pageFromTemplate('Uno'), await pageFromTemplate('Due'), await pageFromTemplate('Tre'), await pageFromTemplate('Quattro')]
    await privacyForAll()
    for (const id of ids.slice(0, 3)) expect(await publishFor(owner, id)).toMatchObject({ ok: true })
    expect(await publishFor(owner, ids[3])).toMatchObject({ ok: false, code: 'limit_reached' })
    // Republishing a page already online is not one more.
    expect(await publishFor(owner, ids[0])).toMatchObject({ ok: true })
    await adminDb.update(subscriptions).set({ planKey: 'pro' }).where(eq(subscriptions.accountId, accountId))
    expect(await publishFor(owner, ids[3])).toMatchObject({ ok: true })

    await adminDb
      .update(subscriptions)
      .set({ status: 'read_only', trialEndsAt: new Date(Date.now() - 1000) })
      .where(eq(subscriptions.accountId, accountId))
    await switchOffFor(owner, ids[3])
    expect(await publishFor(owner, ids[3])).toMatchObject({ ok: false, code: 'forbidden' })
  })
})

describe('visits, submissions and the reports', () => {
  test('visits without people, people after the yes; submissions from the page; the "Landing page" report source', async () => {
    const id = await pageFromTemplate('Contatti')
    await privacyForAll()
    await publishFor(owner, id)
    expect(await recordVisit(id, 'qr', 'visit')).toBe(true)
    expect(await recordVisit(id, 'qr', 'visit_person')).toBe(true)
    expect(await recordVisit(id, 'social', 'visit')).toBe(true)
    const [row] = await adminDb
      .select()
      .from(pageVisits)
      .where(and(eq(pageVisits.pageId, id), eq(pageVisits.source, 'qr')))
    expect(row).toMatchObject({ visits: 2, people: 1 })

    const formId = formsOf((await page(id))!.draft)[0]
    const sent = await submitForm(formId, { values: { name: 'Anna Rossi', email: 'anna@example.com' }, t: 5000, pageId: id, source: 'qr' })
    expect(sent.ok).toBe(true)

    const stats = await withUserDb(owner.userId, tx => pageStats(tx, accountId, id))
    expect(stats).toMatchObject({ visits: 3, people: 1, submissions: 1 })
    expect(stats.bySource.find(s => s.source === 'qr')).toMatchObject({ visits: 2, submissions: 1 })

    const report = await withUserDb(owner.userId, tx =>
      runReport(
        tx,
        accountId,
        { source: 'pages', measure: { ready: 'visits' }, split: [{ field: 'from' }], period: { preset: '12m' }, chart: { type: 'bar' } },
        { role: owner.role },
      ),
    )
    expect(Object.fromEntries(report.rows.map(r => [r.keys[0], r.value]))).toMatchObject({ qr: 2, social: 1 })
    const rate = await withUserDb(owner.userId, tx =>
      runReport(
        tx,
        accountId,
        { source: 'pages', measure: { ready: 'rate' }, split: [{ field: 'page' }], period: { preset: '12m' }, chart: { type: 'bar' } },
        { role: owner.role },
      ),
    )
    expect(rate.rows[0].value).toBeCloseTo(33.33, 1)
  })

  test('a draft or a page that does not exist counts no visit', async () => {
    const id = await pageFromTemplate('Bozza')
    expect(await recordVisit(id, 'other', 'visit')).toBe(false)
    expect(await recordVisit('not-a-uuid', 'other', 'visit')).toBe(false)
  })
})

describe('separation and deleting', () => {
  test('another business neither sees nor changes the pages; its slug is its own', async () => {
    const id = await pageFromTemplate('Contatti')
    const u2 = await createTestUser()
    const other = (await createTestAccount(u2.userId, 'Ferramenta Pinna')).accountId
    const ctx2: ServiceCtx = { userId: u2.userId, accountId: other, role: grantFor('titolare') }
    expect(await withUserDb(u2.userId, tx => getPage(tx, accountId, id))).toBeNull()
    expect(await withUserDb(u2.userId, tx => tx.select().from(landingPages))).toHaveLength(0)
    expect((await switchOffFor(ctx2, id)).ok).toBe(false)
    expect((await deletePageFor(ctx2, id)).ok).toBe(false)
    expect(await page(id)).not.toBeNull()

    const id2 = await pageFromTemplate('Contatti', ctx2)
    await privacyForAll(other)
    await privacyForAll()
    await publishFor(owner, id)
    await publishFor(ctx2, id2)
    const [a] = await adminDb.select({ slug: accounts.publicSlug }).from(accounts).where(eq(accounts.id, other))
    expect(a.slug).toBe('ferramenta-pinna')
    expect((await publicPage('ferramenta-pinna', 'contatti'))?.id).toBe(id2)
    expect((await publicPage('pizzeria-da-lucia', 'contatti'))?.id).toBe(id)
  })

  test('a published page linked by an active automation is not deleted', async () => {
    const id = await pageFromTemplate('Offerta')
    await privacyForAll()
    await publishFor(owner, id)
    const [auto] = await adminDb
      .insert(automations)
      .values({
        accountId,
        name: 'Benvenuto',
        kind: 'trigger',
        status: 'active',
        trigger: { type: 'manual' },
        steps: [{ id: 'end', type: 'end' }],
        activatedAt: new Date(),
      })
      .returning()
    await adminDb
      .insert(automationEmails)
      .values({
        accountId,
        automationId: auto.id,
        name: 'Prima',
        subject: 'Ciao',
        blocks: [{ id: 'b', type: 'button', label: 'Scopri', href: 'https://crm.example/p/pizzeria-da-lucia/offerta', align: 'center' }],
      })
    expect(await deletePageFor(owner, id)).toMatchObject({ ok: false, error: expect.stringContaining('Benvenuto') })
    await adminDb.update(automations).set({ status: 'paused' }).where(eq(automations.id, auto.id))
    expect(await deletePageFor(owner, id)).toMatchObject({ ok: true })
  })
})
