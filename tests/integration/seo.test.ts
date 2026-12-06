import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { companies, emailMessages, notifications, seoScans, seoSites, subscriptions, tasks } from '@/db/schema'
import { grantFor } from '@/features/members/permissions'
import { analyzeSite } from '@/features/seo/analyze'
import { _seoTest, safeFetch } from '@/features/seo/safe-fetch'
import { analyzeSiteFor, deleteSiteFor, getSiteFor, listSitesFor, rescanSiteFor, seoRoom, siteOfCompanyFor, updateSiteFor } from '@/features/seo/service'
import { maybeQueueMonthly, nextMonth, runSeoScanOnce } from '@/features/seo/worker'
import type { ServiceCtx } from '@/lib/service-ctx'
import { runQueueOnce } from '@/features/email/queue'
import { memoryTransport } from '@/features/email/transport'
import { runReport } from '@/features/reports/run'
import { filterWhere } from '@/features/segments/service'
import { sendSeoReportFor } from '@/features/seo/email'
import { seoPdf, seoReportData } from '@/features/seo/pdf'
import { createTestAccount, createTestUser, inSendWindow, memberWithRole, resetDb } from './helpers'

// Tappa 15: the analysis of a site on a local test server (good and bad pages), the queue of the worker, the month,
// the warning, the plan limits, the permissions and the separation between accounts.

let server: http.Server
let port = 0
/** What the test site answers: changed by the tests to make it "worse". */
let site: Record<string, { status?: number; body?: string; type?: string; location?: string }> = {}
const hits: string[] = []

const page = (title: string, extra = '') =>
  `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>${title}</title>
  <meta name="viewport" content="width=device-width, initial-scale=1"><meta name="description" content="Descrizione di ${title} abbastanza lunga per Google, con le parole giuste">
  <link rel="icon" href="/favicon.ico"></head><body><h1>${title}</h1>${extra}<a href="tel:+39070123456">Chiama</a></body></html>`

function goodSite() {
  site = {
    '/': { body: page('Idraulico Pinna a Cagliari', '<a href="/servizi">Servizi</a> <a href="/contatti">Contatti</a> <a href="/rotta">Vecchia</a>') },
    '/servizi': { body: page('Servizi', '<a href="/">Home</a>') },
    '/contatti': { body: page('Servizi', '<p>Stesso titolo per sbaglio</p>') },
    '/rotta': { status: 404, body: 'no' },
    '/privata': { body: page('Privata') },
    '/robots.txt': { body: 'User-agent: *\nDisallow: /privata\n', type: 'text/plain' },
  }
}

const url = (host = 'pinna.test') => `http://${host}:${port}`

let owner: ServiceCtx
let accountId: string

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0]
    hits.push(`${req.headers.host} ${path}`)
    const r = site[path] ?? { status: 404, body: 'no' }
    if (r.location) {
      res.writeHead(r.status ?? 302, { location: r.location })
      return res.end()
    }
    res.writeHead(r.status ?? 200, { 'content-type': r.type ?? 'text/html; charset=utf-8' })
    res.end(r.body ?? '')
  })
  await new Promise<void>(ok => server.listen(0, '127.0.0.1', ok))
  port = (server.address() as AddressInfo).port
  _seoTest.ports.add(String(port))
  _seoTest.lookup = ((_host: string, opts: unknown, cb: (e: null, a: unknown, f?: number) => void) => {
    if (opts && typeof opts === 'object' && (opts as { all?: boolean }).all) return cb(null, [{ address: '127.0.0.1', family: 4 }])
    cb(null, '127.0.0.1', 4)
  }) as never
})
afterAll(async () => {
  _seoTest.lookup = null
  _seoTest.ports.delete(String(port))
  await new Promise(ok => server.close(ok))
})

const quick = { pauseMs: 0, maxMs: 20_000 }

beforeEach(async () => {
  await resetDb()
  goodSite()
  hits.length = 0
  const u = await createTestUser()
  accountId = (await createTestAccount(u.userId, 'Web Mulas')).accountId
  owner = { userId: u.userId, accountId, role: grantFor('titolare') }
})

async function analyzed(target = url()) {
  const r = await analyzeSiteFor(owner, { url: target })
  if (!r.ok) throw new Error(r.error)
  const done = await runSeoScanOnce(new Date(), quick)
  return { ...r.data, done }
}

describe('l’analisi', () => {
  test('pagina iniziale e pagine del sito: link rotti, titoli doppi, robots.txt rispettato', async () => {
    const r = await analyzeSite(url(), quick)
    expect(r.pages.map(p => new URL(p.url).pathname).sort()).toEqual(['/', '/contatti', '/servizi'])
    expect(hits.some(h => h.endsWith('/privata'))).toBe(false)
    const byId = Object.fromEntries(r.checks.map(c => [c.id, c]))
    expect(byId.link_rotti.status).toBe('ko')
    expect(JSON.stringify(byId.link_rotti.data)).toContain('/rotta')
    expect(byId.titoli_doppi.status).not.toBe('ok')
    expect(r.score.total).toBeGreaterThan(0)
    expect(r.score.total).toBeLessThan(100)
  })

  test('tetto di pagine', async () => {
    site['/'] = { body: page('Tante pagine', Array.from({ length: 30 }, (_, i) => `<a href="/p${i}">${i}</a>`).join(' ')) }
    for (let i = 0; i < 30; i++) site[`/p${i}`] = { body: page(`Pagina ${i}`) }
    const r = await analyzeSite(url(), { ...quick, maxPages: 5 })
    expect(r.pages.length).toBe(5)
  })

  test('tetto di tempo: si ferma e lo dice', async () => {
    site['/'] = { body: page('Lento', Array.from({ length: 10 }, (_, i) => `<a href="/p${i}">${i}</a>`).join(' ')) }
    for (let i = 0; i < 10; i++) site[`/p${i}`] = { body: page(`Pagina ${i}`) }
    const r = await analyzeSite(url(), { pauseMs: 200, maxMs: 300 })
    expect(r.truncated).toBe(true)
    expect(r.pages.length).toBeLessThan(11)
  })

  test('reti interne rifiutate, anche dopo un reindirizzamento', async () => {
    await expect(safeFetch('http://10.0.0.1/')).rejects.toMatchObject({ code: 'bloccato' })
    await expect(safeFetch('http://169.254.169.254/latest/meta-data')).rejects.toMatchObject({ code: 'bloccato' })
    await expect(safeFetch(`http://pinna.test:${port + 1 === 65536 ? 1 : port + 1}/`)).rejects.toMatchObject({ code: 'bloccato' })
    site['/'] = { status: 302, location: 'http://169.254.169.254/latest/meta-data' }
    await expect(safeFetch(url())).rejects.toMatchObject({ code: 'bloccato' })
    site['/'] = { status: 302, location: 'http://10.0.0.1:8080/' }
    await expect(analyzeSite(url(), quick)).rejects.toMatchObject({ code: 'bloccato' })
  })
})

describe('siti seguiti e coda', () => {
  test('analisi dal servizio, fatta dal worker, salvata con il punteggio', async () => {
    const { siteId, done } = await analyzed()
    expect(done?.status).toBe('done')
    const list = await listSitesFor(owner)
    expect(list.ok && list.data.map(s => [s.id, s.lastScore])).toEqual([[siteId, done!.score]])
    const d = await getSiteFor(owner, siteId)
    expect(d.ok && d.data.last?.checks.map(c => c.id)).toEqual(expect.arrayContaining(['titolo', 'link_rotti', 'titoli_doppi', 'robots']))
    expect(d.ok && d.data.site.title).toBe('Idraulico Pinna a Cagliari')
    // The page text is never kept: only results and addresses.
    const [raw] = await adminDb.select().from(seoScans)
    expect(JSON.stringify(raw)).not.toContain('070123456')
    expect(JSON.stringify(raw)).not.toContain('Stesso titolo per sbaglio')
  })

  test('lo stesso sito (anche con www) si segue una volta; una sola analisi in coda per sito', async () => {
    const a = await analyzeSiteFor(owner, { url: url() })
    const b = await analyzeSiteFor(owner, { url: url('www.pinna.test') })
    expect(a.ok && b.ok && a.data.siteId === b.data.siteId && a.data.scanId === b.data.scanId).toBe(true)
  })

  test('un’analisi alla volta per attività', async () => {
    await analyzeSiteFor(owner, { url: url() })
    await analyzeSiteFor(owner, { url: url('altro.test') })
    await adminDb
      .update(seoScans)
      .set({ status: 'running', startedAt: new Date() })
      .where(eq(seoScans.siteId, (await adminDb.select().from(seoSites).where(eq(seoSites.host, 'pinna.test')))[0].id))
    expect(await runSeoScanOnce(new Date(), quick)).toBeNull()
    // One left "running" by a worker that stopped is closed after a while.
    const later = new Date(Date.now() + 11 * 60_000)
    const r = await runSeoScanOnce(later, quick)
    expect(r?.status).toBe('done')
    const states = await adminDb.select({ status: seoScans.status, error: seoScans.errorCode }).from(seoScans)
    expect(states).toContainEqual({ status: 'failed', error: 'timeout' })
  })

  test('sito che non risponde: analisi fallita con il motivo', async () => {
    site['/'] = { status: 500, body: 'errore' }
    const { done } = await analyzed()
    expect(done?.status).toBe('failed')
    const [s] = await adminDb.select().from(seoScans)
    expect(s.errorCode).toBe('errore_http')
  })

  test('pagine social rifiutate', async () => {
    const r = await analyzeSiteFor(owner, { url: 'https://www.facebook.com/idraulicopinna' })
    expect(r.ok).toBe(false)
  })
})

describe('ogni mese, con il confronto', () => {
  test('ripetuta una volta sola a notte, confronto, avviso se peggiora', async () => {
    const { siteId } = await analyzed()
    const [s1] = await adminDb.select().from(seoSites)
    expect(s1.nextScanOn).toBe(nextMonth(new Date().toISOString().slice(0, 10)))
    // A month later, at 3 in Rome: the site lost its title and its viewport, and asks Google not to index it.
    await adminDb.update(seoSites).set({ nextScanOn: '2026-01-01' })
    site['/'] = { body: '<html><head><meta name="robots" content="noindex"></head><body>Nuovo sito</body></html>' }
    const night = new Date('2027-02-10T02:30:00Z')
    expect(await maybeQueueMonthly(night)).toBe(true)
    expect(await maybeQueueMonthly(night)).toBe(false)
    expect(await maybeQueueMonthly(new Date('2027-02-10T22:00:00Z'))).toBe(false)
    const queued = await adminDb.select().from(seoScans).where(eq(seoScans.trigger, 'monthly'))
    expect(queued).toHaveLength(1)
    const r = await runSeoScanOnce(night, quick)
    expect(r?.warned).toBe(true)
    const [last] = await adminDb.select().from(seoScans).where(eq(seoScans.trigger, 'monthly'))
    expect(last.comparison?.delta).toBeLessThanOrEqual(-10)
    expect(last.comparison?.added).toContain('indicizzazione')
    const [t] = await adminDb.select().from(tasks)
    expect(t.title).toContain('pinna.test')
    expect(t.assignedUserId).toBe(owner.userId)
    expect(t.priority).toBe('high')
    const n = await adminDb.select().from(notifications).where(eq(notifications.userId, owner.userId))
    expect(n.map(x => x.title)).toContain('Il sito pinna.test è peggiorato')
    expect(n[0].href).toBe(`/seo/${siteId}`)
  })

  test('niente avviso se resta uguale; niente ripetizione se il mese è spento', async () => {
    const { siteId } = await analyzed()
    await rescanSiteFor(owner, siteId)
    expect((await runSeoScanOnce(new Date(), quick))?.warned).toBe(false)
    await updateSiteFor(owner, siteId, { monthly: false })
    await adminDb.update(seoSites).set({ nextScanOn: '2026-01-01' })
    await maybeQueueMonthly(new Date('2027-02-10T02:30:00Z'))
    expect(await adminDb.select().from(seoScans).where(eq(seoScans.trigger, 'monthly'))).toHaveLength(0)
  })

  test('in sola lettura niente analisi', async () => {
    await analyzeSiteFor(owner, { url: url() })
    await adminDb.update(subscriptions).set({ status: 'read_only' }).where(eq(subscriptions.accountId, accountId))
    expect(await runSeoScanOnce(new Date(), quick)).toBeNull()
    const ro = { ...owner, role: { ...owner.role, readOnly: true } }
    expect((await analyzeSiteFor(ro, { url: url('altro.test') })).ok).toBe(false)
  })
})

describe('limiti, permessi, attività separate', () => {
  test('piano Base: 5 siti e 30 analisi a mano al mese', async () => {
    await adminDb.update(subscriptions).set({ planKey: 'base' }).where(eq(subscriptions.accountId, accountId))
    for (let i = 0; i < 5; i++) expect((await analyzeSiteFor(owner, { url: url(`s${i}.test`) })).ok).toBe(true)
    const sixth = await analyzeSiteFor(owner, { url: url('s6.test') })
    expect(!sixth.ok && sixth.code).toBe('limit_reached')
    const [s] = await adminDb.select().from(seoSites).limit(1)
    await adminDb.insert(seoScans).values(Array.from({ length: 25 }, () => ({ accountId, siteId: s.id, status: 'done' as const })))
    expect((await seoRoom(accountId, 'seoScansMonth')).ok).toBe(false)
    // The monthly ones do not count.
    await adminDb.update(seoScans).set({ trigger: 'monthly' }).where(eq(seoScans.status, 'done'))
    expect((await seoRoom(accountId, 'seoScansMonth')).ok).toBe(true)
  })

  test('marketing analizza ma non elimina; cassa non vede niente; un’altra attività non vede', async () => {
    const { siteId } = await analyzed()
    const m = await createTestUser()
    await memberWithRole(accountId, m.userId, 'marketing')
    const mk: ServiceCtx = { userId: m.userId, accountId, role: grantFor('marketing') }
    expect((await rescanSiteFor(mk, siteId)).ok).toBe(true)
    expect((await deleteSiteFor(mk, siteId)).ok).toBe(false)
    const c = await createTestUser()
    await memberWithRole(accountId, c.userId, 'cassa')
    const cs: ServiceCtx = { userId: c.userId, accountId, role: grantFor('cassa') }
    expect((await listSitesFor(cs)).ok).toBe(false)
    // RLS too: the cash desk role reads nothing even going around the service.
    expect(await withUserDb(c.userId, tx => tx.select().from(seoSites))).toHaveLength(0)
    const o = await createTestUser()
    const other = (await createTestAccount(o.userId, 'Altra')).accountId
    const oc: ServiceCtx = { userId: o.userId, accountId: other, role: grantFor('titolare') }
    expect((await getSiteFor(oc, siteId)).ok).toBe(false)
    expect(await withUserDb(o.userId, tx => tx.select().from(seoScans))).toHaveLength(0)
    expect((await deleteSiteFor(owner, siteId)).ok).toBe(true)
    expect(await adminDb.select().from(seoScans)).toHaveLength(0)
  })

  test('dalla scheda dell’azienda', async () => {
    const [co] = await adminDb.insert(companies).values({ accountId, name: 'Idraulica Pinna', website: url() }).returning({ id: companies.id })
    const r = await analyzeSiteFor(owner, { url: url(), companyId: co.id })
    expect(r.ok).toBe(true)
    await runSeoScanOnce(new Date(), quick)
    const s = await siteOfCompanyFor(owner, co.id)
    expect(s?.lastScore).toBeGreaterThan(0)
    expect(
      await adminDb
        .select()
        .from(seoSites)
        .where(and(eq(seoSites.companyId, co.id))),
    ).toHaveLength(1)
  })
})

describe('report, filtri, PDF ed email', () => {
  test('fonte "Analisi SEO", punteggio nelle aziende e nei filtri', async () => {
    const [co] = await adminDb.insert(companies).values({ accountId, name: 'Idraulica Pinna' }).returning({ id: companies.id })
    await adminDb.insert(companies).values({ accountId, name: 'Senza sito' })
    const { done } = await analyzed()
    await adminDb.update(seoSites).set({ companyId: co.id })
    const run = (input: object) =>
      withUserDb(owner.userId, tx =>
        runReport(tx, accountId, { period: { preset: 'tutto' }, chart: { type: 'number' }, split: [], ...input }, { role: owner.role }),
      )
    expect((await run({ source: 'seo', measure: { ready: 'avg_score' } })).rows[0].value).toBe(done!.score)
    expect((await run({ source: 'seo', measure: { ready: 'sites' } })).rows[0].value).toBe(1)
    const problems = await run({ source: 'seo', measure: { ready: 'sites' }, split: [{ field: 'problem' }], chart: { type: 'bar' } })
    expect(problems.rows.map(r => r.keys[0])).toContain('link_rotti')
    const byCompany = await run({ source: 'companies', measure: { op: 'max', field: 'seo_score' }, split: [{ field: 'name' }], chart: { type: 'bar' } })
    expect(byCompany.rows.find(r => r.keys[0] === 'Idraulica Pinna')?.value).toBe(done!.score)
    // "punteggio sotto 50" or above: the company filter.
    const names = (op: string, value: number) =>
      withUserDb(owner.userId, async tx => {
        const where = await filterWhere(tx, accountId, 'company', { match: 'all', conditions: [{ field: 'seo.score', op, value } as never] })
        return (
          await tx
            .select({ name: companies.name })
            .from(companies)
            .where(and(eq(companies.accountId, accountId), where))
        ).map(r => r.name)
      })
    expect(await names('gte', 1)).toEqual(['Idraulica Pinna'])
    expect(await names('lt', 1)).toEqual([])
    // The cash desk role does not see the SEO source.
    const c = await createTestUser()
    await memberWithRole(accountId, c.userId, 'cassa')
    await expect(
      withUserDb(c.userId, tx =>
        runReport(tx, accountId, { source: 'seo', measure: { op: 'count' }, split: [], chart: { type: 'number' } }, { role: grantFor('cassa') }),
      ),
    ).rejects.toThrow()
  })

  test('PDF con il punteggio e il confronto; email con il PDF allegato', async () => {
    const [co] = await adminDb.insert(companies).values({ accountId, name: 'Idraulica Pinna', email: 'pinna@example.com' }).returning({ id: companies.id })
    const { siteId } = await analyzed()
    await adminDb.update(seoSites).set({ companyId: co.id })
    await rescanSiteFor(owner, siteId)
    await runSeoScanOnce(new Date(), quick)
    const report = await withUserDb(owner.userId, tx => seoReportData(tx, accountId, siteId))
    expect(report?.before).not.toBeNull()
    const pdf = await seoPdf(report!)
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
    const sent = await sendSeoReportFor(owner, siteId, { to: 'pinna@example.com', subject: 'Analisi del sito', text: 'Buongiorno, in allegato.' })
    expect(sent.ok).toBe(true)
    const transport = memoryTransport()
    await runQueueOnce({ transport, now: inSendWindow() })
    const [mail] = await adminDb.select().from(emailMessages)
    expect(mail.status).toBe('sent')
    expect(transport.sent[0].attachments?.[0].filename).toMatch(/^analisi-pinna\.test-\d{4}-\d{2}-\d{2}\.pdf$/)
    // Only who may export: marketing yes, the collaborator no.
    const k = await createTestUser()
    await memberWithRole(accountId, k.userId, 'collaboratore')
    expect(
      (await sendSeoReportFor({ userId: k.userId, accountId, role: grantFor('collaboratore') }, siteId, { to: 'pinna@example.com', subject: 'x', text: 'y' }))
        .ok,
    ).toBe(false)
  })
})
