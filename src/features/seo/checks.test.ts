import { describe, expect, test } from 'vitest'
import {
  compareScans,
  disallowed,
  homeChecks,
  needsWarning,
  pageFacts,
  pageSpeedCheck,
  problemsFirst,
  readRobots,
  scoreOf,
  siteChecks,
  type SeoCheck,
} from './checks'

const byId = (checks: SeoCheck[]) => Object.fromEntries(checks.map(c => [c.id, c]))

const GOOD = `<!doctype html><html lang="it"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pizzeria Da Mario — Pizza al taglio a Milano</title>
<meta name="description" content="Pizza al taglio e da asporto ad Affori, Milano. Ordina su WhatsApp e ritira in negozio senza attesa.">
<meta property="og:title" content="Pizzeria Da Mario"><meta property="og:image" content="https://esempio.it/og.jpg">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Restaurant","name":"Da Mario"}</script>
</head><body><h1>Pizzeria Da Mario</h1><img src="/a.jpg" alt="Pizza">
<a href="https://wa.me/393331234567">WhatsApp</a> <a href="mailto:info@esempio.it">Email</a>
<a href="/privacy.html">Privacy</a><footer>© 2026 Da Mario · P.IVA 01234567890</footer></body></html>`

const OLD = `<html><head><title>Home</title><meta name="viewport" content="width=1024, user-scalable=no">
<script src="http://cdn.esempio.it/jquery.js"></script></head>
<body><h1>Benvenuti</h1><h1>Chi siamo</h1>${'<img src="x.jpg">'.repeat(8)}
<p>Chiamaci al 0965 123456</p><p>Copyright 2014 Ditta Rossi</p><meta name="robots" content="noindex"></body></html>`

const now = new Date('2026-11-27')

describe('the checks of the home page (as on the site)', () => {
  test('a well made page gets everything', () => {
    const r = homeChecks({
      finalUrl: 'https://esempio.it/',
      headers: { 'content-encoding': 'br' },
      html: GOOD,
      bytes: 9000,
      ms: 300,
      sitemap: true,
      httpRedirectsToHttps: true,
      now,
    })
    for (const c of r.checks) expect(c.status, c.id).toBe('ok')
    expect(scoreOf(r.checks).total).toBe(100)
    expect(r.title).toContain('Da Mario')
  })

  test('an old page shows the right problems', () => {
    const c = byId(
      homeChecks({
        finalUrl: 'https://esempio.it/',
        headers: {},
        html: OLD,
        bytes: 700 * 1024,
        ms: 2500,
        sitemap: false,
        httpRedirectsToHttps: false,
        redirects: 3,
        now,
      }).checks,
    )
    expect(c.redirect_https.status).toBe('ko')
    expect(c.contenuti_misti.data.n).toBe(1)
    expect(c.viewport.status).toBe('warn')
    expect(c.zoom.status).toBe('ko')
    expect(c.titolo.status).toBe('warn')
    expect(c.descrizione.status).toBe('ko')
    expect(c.h1.status).toBe('warn')
    expect(c.alt.status).toBe('ko')
    expect(c.indicizzazione.status).toBe('ko')
    expect(c.compressione.status).toBe('ko')
    expect(c.immagini_lazy.status).toBe('warn')
    expect(c.telefono_cliccabile.status).toBe('warn')
    expect(c.aggiornato.data.year).toBe(2014)
    expect(c.redirect_catena.status).toBe('warn')
  })

  test('without https there is no redirect check; the score uses only the checks done', () => {
    const r = homeChecks({ finalUrl: 'http://esempio.it/', headers: {}, html: GOOD, bytes: 100, ms: 100, now })
    const c = byId(r.checks)
    expect(c.https.status).toBe('ko')
    expect(c.redirect_https).toBeUndefined()
    expect(c.sitemap).toBeUndefined()
    expect(scoreOf(r.checks).total).toBeLessThan(100)
  })
})

describe('more pages', () => {
  const home = 'https://esempio.it/'
  const page = (path: string, html: string, status = 200, ms = 200) => pageFacts(`https://esempio.it${path}`, status, ms, html)

  test('broken links, double titles, pages without H1, wrong canonical', () => {
    const pages = [
      page('/', GOOD),
      page('/a', '<title>Uguale</title><meta name="description" content="x"><h1>A</h1>'),
      page('/b', '<title>Uguale</title><meta name="description" content="y">'),
      page('/c', '<title>C</title><meta name="robots" content="noindex"><link rel="canonical" href="https://altro.it/c"><h1>C</h1>', 200, 2500),
    ]
    const c = byId(
      siteChecks({
        home,
        pages,
        broken: [
          { url: 'https://esempio.it/vecchia', from: 'https://esempio.it/a', status: 404, external: false },
          { url: 'https://fuori.it/', from: home, status: 500, external: true },
        ],
        robotsBlocksAll: false,
      }),
    )
    expect(c.link_rotti).toMatchObject({ status: 'ko', data: { n: 1, external: 1 } })
    expect(c.titoli_doppi.status).toBe('warn')
    expect((c.titoli_doppi.data.groups as { pages: string[] }[])[0].pages).toEqual(['/a', '/b'])
    expect(c.pagine_senza_h1).toMatchObject({ data: { n: 1, total: 3 } })
    expect(c.pagine_noindex.status).toBe('warn')
    expect(c.pagine_lente.data.n).toBe(1)
    expect(c.canonical.status).toBe('ko')
    expect(c.robots.status).toBe('ok')
  })

  test('robots.txt that closes everything, and the paths it closes', () => {
    expect(readRobots('User-agent: *\nDisallow: /').blocksAll).toBe(true)
    expect(readRobots('User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nDisallow: /admin\nSitemap: https://x.it/s.xml')).toEqual({
      blocksAll: false,
      disallow: ['/admin'],
      sitemaps: ['https://x.it/s.xml'],
    })
    expect(disallowed('/admin/login', ['/admin'])).toBe(true)
    expect(disallowed('/blog/x.pdf', ['/*.pdf$'])).toBe(true)
    expect(disallowed('/blog/x.pdf?a', ['/*.pdf$'])).toBe(false)
    expect(disallowed('/chi-siamo', ['/admin'])).toBe(false)
  })
})

describe('score, order and comparison', () => {
  test('serious problems first, then ko by weight, then warn', () => {
    const checks: SeoCheck[] = [
      { id: 'alt', cat: 'google', weight: 4, status: 'warn', earned: 2, data: {} },
      { id: 'viewport', cat: 'telefono', weight: 14, status: 'ko', earned: 0, data: {} },
      { id: 'indicizzazione', cat: 'google', weight: 4, status: 'ko', earned: 0, data: {} },
      { id: 'lingua', cat: 'google', weight: 2, status: 'ok', earned: 2, data: {} },
      { id: 'descrizione', cat: 'google', weight: 5, status: 'ko', earned: 0, data: {} },
    ]
    const r = problemsFirst(checks)
    expect(r.problems.map(c => c.id)).toEqual(['viewport', 'indicizzazione', 'descrizione', 'alt'])
    expect(r.fine.map(c => c.id)).toEqual(['lingua'])
  })

  test('PageSpeed counts for 10 points', () => {
    expect(pageSpeedCheck({ score: 45, lcp: '4,1 s', cls: null, inp: null, field: false })).toMatchObject({ status: 'ko', earned: 5 })
    expect(pageSpeedCheck({ score: 95, lcp: null, cls: null, inp: null, field: true })).toMatchObject({ status: 'ok', earned: 10 })
  })

  test('fixed, new and worse problems; a warning when it drops by 10 or a serious one appears', () => {
    const c = (id: string, status: SeoCheck['status']): SeoCheck => ({ id, cat: 'google', weight: 4, status, earned: 0, data: {} })
    const r = compareScans(
      { score: 80, checks: [c('alt', 'ko'), c('h1', 'ok'), c('titolo', 'warn')] },
      { score: 72, checks: [c('alt', 'ok'), c('h1', 'warn'), c('titolo', 'ko'), c('link_rotti', 'ko')] },
    )
    expect(r).toEqual({ delta: -8, fixed: ['alt'], added: ['h1', 'link_rotti'], worse: ['titolo'] })
    expect(needsWarning(r)).toBe(false)
    expect(needsWarning({ ...r, delta: -10 })).toBe(true)
    expect(needsWarning({ delta: 0, fixed: [], added: ['https'], worse: [] })).toBe(true)
  })
})

describe('texts', () => {
  test('every check made has a text', async () => {
    const { CHECK_TEXT } = await import('./texts')
    const ids = [
      ...homeChecks({
        finalUrl: 'https://esempio.it/',
        headers: {},
        html: OLD,
        bytes: 700 * 1024,
        ms: 2500,
        sitemap: false,
        httpRedirectsToHttps: false,
        redirects: 3,
        now,
      }).checks,
      ...siteChecks({
        home: 'https://esempio.it/',
        pages: [pageFacts('https://esempio.it/', 200, 1, GOOD), pageFacts('https://esempio.it/a', 200, 1, '<link rel="canonical" href="/a">')],
        broken: [],
        robotsBlocksAll: true,
      }),
      pageSpeedCheck({ score: 10, lcp: null, cls: null, inp: null, field: false }),
    ].map(c => c.id)
    for (const id of ids) expect(CHECK_TEXT[id], id).toBeDefined()
  })
})
