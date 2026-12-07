import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import {
  accounts,
  automations,
  contacts,
  customFieldDefs,
  forms,
  growthSettings,
  marketStudies,
  notifications,
  referrals,
  socialPosts,
  subscriptions,
  tags,
  tasks,
} from '@/db/schema'
import { giftMonth, setGrowth } from '@/features/admin/service'
import { grantFor } from '@/features/members/permissions'
import { setMxLookup } from '@/features/sites/form-spam'
import { submitForm } from '@/features/sites/forms'
import {
  deleteStudyFor,
  linkState,
  markGivenFor,
  prepareLinkFor,
  referralCodeFor,
  requestStudyFor,
  saveWeeklyFor,
  STUDIES_PER_DAY,
} from '@/features/growth/service'
import type { OsmElement } from '@/features/growth/market'
import { followReferrals, mondayOf, runMarketStudyOnce, scheduleWeeklyPosts } from '@/features/growth/worker'
import { withUserDb } from '@/db/client'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

// Tappa 17 "Farsi trovare": the link with the analysis of the site, the market studies, the weekly posts, the referrals.

let owner: ServiceCtx
const privacy = { privacyUrl: 'https://sito.example/privacy.html' }
let accountId: string

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  accountId = (await createTestAccount(u.userId, 'Simone Web')).accountId
  owner = { userId: u.userId, accountId, role: grantFor('titolare') }
  await setGrowth(u.userId, accountId, true)
  setMxLookup(async () => 'yes')
})
afterEach(() => setMxLookup(null))

describe('switched on only from the panel', () => {
  test('with the part off nothing can be done', async () => {
    await setGrowth(owner.userId, accountId, false)
    expect(await prepareLinkFor(owner, privacy)).toMatchObject({ ok: false, code: 'forbidden' })
    expect(await requestStudyFor(owner, { sector: 'bar', area: 'Vasto', areaLevel: 'comune' })).toMatchObject({ ok: false, code: 'forbidden' })
  })

  test('the panel switches it on and the account keeps it', async () => {
    const [a] = await adminDb.select({ modules: accounts.modules }).from(accounts).where(eq(accounts.id, accountId))
    expect(a.modules.growth).toBe(true)
  })

  test('a collaborator cannot use it', async () => {
    const u = await createTestUser()
    await memberWithRole(accountId, u.userId, 'collaboratore')
    const ctx = { userId: u.userId, accountId, role: grantFor('collaboratore') }
    expect(await requestStudyFor(ctx, { sector: 'bar', area: 'Vasto', areaLevel: 'comune' })).toMatchObject({ ok: false, code: 'forbidden' })
  })
})

describe('collegamento con l’analisi del sito', () => {
  test('one click makes fields, tag, form and the automation (off); a second click makes no copies', async () => {
    const r = await prepareLinkFor(owner, privacy)
    expect(r.ok).toBe(true)
    expect(await prepareLinkFor(owner, { privacyUrl: 'ftp://x' })).toMatchObject({ ok: false, code: 'invalid' })
    const again = await prepareLinkFor(owner, privacy)
    expect(again).toEqual(r)
    expect(await adminDb.select().from(forms).where(eq(forms.accountId, accountId))).toHaveLength(1)
    const autos = await adminDb.select().from(automations).where(eq(automations.accountId, accountId))
    expect(autos).toHaveLength(1)
    expect(autos[0]).toMatchObject({ status: 'draft', trigger: { type: 'form_submitted' } })
    expect(await adminDb.select().from(customFieldDefs).where(eq(customFieldDefs.accountId, accountId))).toHaveLength(5)
    expect(await adminDb.select().from(tags).where(eq(tags.accountId, accountId))).toHaveLength(1)
    const state = await withUserDb(owner.userId, tx => linkState(tx, accountId))
    expect(state).toMatchObject({ formId: r.ok && r.data.formId, fieldsReady: true, requests30: 0 })
  })

  test('a request from the site comes in with scores, problems and code; the owner gets the task', async () => {
    const r = await prepareLinkFor(owner, privacy)
    if (!r.ok) throw new Error(r.error)
    const sent = await submitForm(r.data.formId, {
      t: 5000,
      values: {
        name: 'Anna Pinna',
        email: 'anna@example.com',
        company: 'B&B Il Mare',
        'custom:punteggio_sito': '42',
        'custom:punteggio_presenza': '55',
        'custom:problemi_principali': 'Niente https; scheda Google senza orari',
        'custom:codice_passaparola': 'mario-7k3p',
        'custom:provenienza': 'analisi',
      },
      consentEmail: true,
    })
    expect(sent.ok).toBe(true)
    const [c] = await adminDb.select().from(contacts).where(eq(contacts.accountId, accountId))
    expect(c.custom).toMatchObject({ punteggio_sito: 42, punteggio_presenza: 55, provenienza: 'analisi', codice_passaparola: 'mario-7k3p' })
    const [t] = await adminDb.select().from(tasks).where(eq(tasks.accountId, accountId))
    expect(t.title).toBe('Prepara la bozza per Anna')
    expect(t.assignedUserId).toBe(owner.userId)
  })
})

describe('studio di mercato', () => {
  const elements: OsmElement[] = [
    { type: 'node', id: 1, tags: { name: 'Da Mario', website: 'damario.example' } },
    { type: 'node', id: 2, tags: { name: 'Il Faro', 'contact:instagram': 'ilfaro' } },
    { type: 'node', id: 3, tags: { name: 'Lo Scoglio' } },
  ]

  test('the worker counts and saves only the numbers', async () => {
    const s = await requestStudyFor(owner, { sector: 'ristorante', area: 'Vasto', areaLevel: 'comune' })
    if (!s.ok) throw new Error(s.error)
    const fakeAnalyze = (async () => ({ finalUrl: 'http://damario.example/', score: { total: 40 }, checks: [{ id: 'viewport', status: 'ko' }] })) as never
    const done = await runMarketStudyOnce(new Date(), { overpass: async () => elements, analyze: fakeAnalyze })
    expect(done).toEqual({ id: s.data.id, status: 'done' })
    const [row] = await adminDb.select().from(marketStudies).where(eq(marketStudies.id, s.data.id))
    expect(row.counts).toEqual({ total: 3, withSite: 1, socialOnly: 1, nothing: 1, sample: { analysed: 1, avgScore: 40, noHttps: 1, notMobile: 1 } })
    expect(JSON.stringify(row)).not.toContain('Da Mario')
    expect(await runMarketStudyOnce()).toBeNull()
  })

  test('OpenStreetMap busy: the study fails with a clear reason', async () => {
    const { StudyError } = await import('@/features/growth/worker')
    await requestStudyFor(owner, { sector: 'bar', area: 'Abruzzo', areaLevel: 'regione' })
    const r = await runMarketStudyOnce(new Date(), {
      overpass: async () => {
        throw new StudyError('troppo_grande')
      },
    })
    expect(r?.status).toBe('failed')
    const [row] = await adminDb.select().from(marketStudies).where(eq(marketStudies.accountId, accountId))
    expect(row.errorCode).toBe('troppo_grande')
  })

  test('at most 20 a day; a bad filter is refused; a study can be deleted', async () => {
    expect(await requestStudyFor(owner, { sector: 'tag', osmTag: 'shop=x"]', area: 'Vasto', areaLevel: 'comune' })).toMatchObject({ ok: false })
    let last = ''
    for (let i = 0; i < STUDIES_PER_DAY; i++) {
      const r = await requestStudyFor(owner, { sector: 'bar', area: `Zona ${i}`, areaLevel: 'comune' })
      if (r.ok) last = r.data.id
    }
    expect(await requestStudyFor(owner, { sector: 'bar', area: 'Altro', areaLevel: 'comune' })).toMatchObject({ ok: false, code: 'limit_reached' })
    expect(await deleteStudyFor(owner, last)).toEqual({ ok: true, data: null })
  })
})

describe('due post a settimana', () => {
  test('on Monday two scheduled posts, once per week', async () => {
    expect((await saveWeeklyFor(owner, { on: true, channels: ['instagram'], days: [2, 4], time: '12:30', link: 'https://sito.example/analisi.html' })).ok).toBe(
      true,
    )
    const monday = new Date('2027-03-01T07:30:00Z')
    expect(mondayOf(new Date('2027-03-04T10:00:00Z'))).toBe('2027-03-01')
    expect(await scheduleWeeklyPosts(monday)).toBe(2)
    expect(await scheduleWeeklyPosts(monday)).toBe(0)
    const posts = await adminDb.select().from(socialPosts).where(eq(socialPosts.accountId, accountId))
    expect(posts.map(p => p.status)).toEqual(['scheduled', 'scheduled'])
    expect(posts.every(p => p.link === 'https://sito.example/analisi.html')).toBe(true)
    const [g] = await adminDb.select().from(growthSettings).where(eq(growthSettings.accountId, accountId))
    expect(g).toMatchObject({ lastWeek: '2027-03-01', rotation: 2 })
    expect(await scheduleWeeklyPosts(new Date('2027-03-08T07:30:00Z'))).toBe(2)
  })

  test('switched off, nothing is made', async () => {
    await saveWeeklyFor(owner, { on: false, channels: ['instagram'], days: [2], time: '12:30', link: '' })
    expect(await scheduleWeeklyPosts(new Date('2027-03-01T07:30:00Z'))).toBe(0)
  })
})

describe('passaparola', () => {
  test('code, link to who brought the person, gift to give when they become a customer', async () => {
    const [mario] = await adminDb.insert(contacts).values({ accountId, firstName: 'Mario', email: 'mario@example.com', stage: 'customer' }).returning()
    const code = await referralCodeFor(owner, mario.id)
    if (!code.ok) throw new Error(code.error)
    expect(code.data.code).toMatch(/^MARIO-[A-Z2-9]{4}$/)
    expect(await referralCodeFor(owner, mario.id)).toEqual(code)
    const [anna] = await adminDb
      .insert(contacts)
      .values({ accountId, firstName: 'Anna', email: 'anna@example.com', stage: 'lead', custom: { codice_passaparola: code.data.code.toLowerCase() } })
      .returning()
    const now = new Date()
    expect(await followReferrals(now)).toEqual({ linked: 1, earned: 0 })
    expect(await followReferrals(now)).toEqual({ linked: 0, earned: 0 })
    await adminDb.update(contacts).set({ stage: 'customer' }).where(eq(contacts.id, anna.id))
    expect(await followReferrals(now)).toEqual({ linked: 0, earned: 1 })
    const [r] = await adminDb.select().from(referrals).where(eq(referrals.accountId, accountId))
    expect(r.status).toBe('earned')
    const [t] = await adminDb
      .select()
      .from(tasks)
      .where(and(eq(tasks.accountId, accountId), eq(tasks.contactId, mario.id)))
    expect(t.title).toBe('Regala un mese di CRM e della suite a Mario')
    expect(await adminDb.select().from(notifications).where(eq(notifications.accountId, accountId))).toHaveLength(1)
    expect(await markGivenFor(owner, r.id)).toEqual({ ok: true, data: null })
    expect(await markGivenFor(owner, r.id)).toMatchObject({ ok: false })
  })

  test('the month in gift adds to the free months still running', async () => {
    const now = new Date('2027-01-10T10:00:00Z')
    const r1 = await giftMonth(owner.userId, accountId, now)
    expect(r1.ok && r1.data.until.toISOString().slice(0, 10)).toBe('2027-02-10')
    const r2 = await giftMonth(owner.userId, accountId, now)
    expect(r2.ok && r2.data.until.toISOString().slice(0, 10)).toBe('2027-03-10')
    const [s] = await adminDb.select().from(subscriptions).where(eq(subscriptions.accountId, accountId))
    expect(s.freeUntil?.toISOString().slice(0, 10)).toBe('2027-03-10')
  })
})
