import { meta, parseHtml, type Doc } from './html'

// The checks of the site analysis (tappa 15). The 25 of the home page come from the free analysis on Simone's site
// (Sito-web, netlify/functions/lib/controlli.mjs), the others look at up to 50 pages. Pure: they get the facts and
// give the result. A check that cannot be done is not in the list, so it does not weigh on the score.

export const SEO_GROUPS = ['sicurezza', 'telefono', 'google', 'velocita', 'contatti'] as const
export type SeoGroup = (typeof SEO_GROUPS)[number]
export type CheckStatus = 'ok' | 'warn' | 'ko'

export type SeoCheck = { id: string; cat: SeoGroup; weight: number; status: CheckStatus; earned: number; data: Record<string, unknown> }

export type HomeFacts = {
  finalUrl: string
  headers: Record<string, string | string[] | undefined>
  html: string
  bytes: number
  ms: number
  truncated?: boolean
  sitemap?: boolean | null
  httpRedirectsToHttps?: boolean | null
  redirects?: number
  now?: Date
}

const BUSINESS_TYPES =
  /"@type"\s*:\s*\[?\s*"(LocalBusiness|Organization|Corporation|Restaurant|FoodEstablishment|CafeOrCoffeeShop|BarOrPub|Bakery|LodgingBusiness|Hotel|BedAndBreakfast|Store|ProfessionalService|MedicalBusiness|Physician|Dentist|HealthAndBeautyBusiness|BeautySalon|HairSalon|SportsActivityLocation|AutoRepair|HomeAndConstructionBusiness|LegalService|Attorney|AccountingService|RealEstateAgent|TravelAgency|EntertainmentBusiness|Winery|Person|Product|WebSite)"/i

const SOCIAL_HOSTS = /(^|\.)(facebook\.com|fb\.com|instagram\.com|linktr\.ee|tiktok\.com|wa\.me|business\.site|google\.com|maps\.app\.goo\.gl)$/i
export const isSocial = (host: string) => SOCIAL_HOSTS.test(String(host || ''))

function collector() {
  const checks: SeoCheck[] = []
  const add = (id: string, cat: SeoGroup, weight: number, status: CheckStatus, data: Record<string, unknown> = {}, earned?: number) => {
    const e = earned ?? (status === 'ok' ? weight : status === 'warn' ? Math.round(weight / 2) : 0)
    checks.push({ id, cat, weight, status, earned: Math.max(0, Math.min(weight, e)), data })
  }
  return { checks, add }
}

const lowerHeaders = (h: HomeFacts['headers']) =>
  Object.fromEntries(Object.entries(h || {}).map(([k, v]) => [k.toLowerCase(), Array.isArray(v) ? v.join(', ') : String(v ?? '')]))

/** The checks of the home page (the same of the free analysis on the site). */
export function homeChecks(f: HomeFacts, doc: Doc = parseHtml(f.html)): { checks: SeoCheck[]; title: string; generator: string | null } {
  const now = f.now || new Date()
  const final = new URL(f.finalUrl)
  const https = final.protocol === 'https:'
  const h = lowerHeaders(f.headers)
  const { checks, add } = collector()

  // Security
  add('https', 'sicurezza', 10, https ? 'ok' : 'ko')
  if (https && f.httpRedirectsToHttps !== null && f.httpRedirectsToHttps !== undefined)
    add('redirect_https', 'sicurezza', 5, f.httpRedirectsToHttps ? 'ok' : 'ko')
  if (https) {
    const insecure = [
      ...doc.tags('img').map(a => a.src),
      ...doc.tags('iframe').map(a => a.src),
      ...doc.tags('source').map(a => a.src),
      ...doc.scripts.map(a => a.src),
      ...doc
        .tags('link')
        .filter(a => /stylesheet/i.test(a.rel || ''))
        .map(a => a.href),
    ].filter(s => s && /^http:\/\//i.test(s.trim()))
    add('contenuti_misti', 'sicurezza', 5, insecure.length ? 'ko' : 'ok', { n: insecure.length })
  }

  // Phone
  const vp = meta(doc, 'viewport')
  if (vp === null) add('viewport', 'telefono', 14, 'ko')
  else add('viewport', 'telefono', 14, /width\s*=\s*device-width/i.test(vp) ? 'ok' : 'warn')
  if (vp !== null) {
    const max = vp.match(/maximum-scale\s*=\s*([\d.]+)/i)
    const noZoom = /user-scalable\s*=\s*(no|0)\b/i.test(vp) || (max ? Number(max[1]) < 2 : false)
    add('zoom', 'telefono', 6, noZoom ? 'ko' : 'ok')
  }

  // Google
  const titles = doc.pairs('title')
  const title = titles.length ? titles[0].text : ''
  if (!title) add('titolo', 'google', 5, 'ko')
  else add('titolo', 'google', 5, title.length < 10 || title.length > 65 ? 'warn' : 'ok', { len: title.length, text: title.slice(0, 120) })

  const desc = meta(doc, 'description')
  if (!desc) add('descrizione', 'google', 5, 'ko')
  else add('descrizione', 'google', 5, desc.length < 50 || desc.length > 170 ? 'warn' : 'ok', { len: desc.length })

  const h1 = doc.pairs('h1')
  add('h1', 'google', 4, h1.length === 1 ? 'ok' : h1.length === 0 ? 'ko' : 'warn', { n: h1.length })

  const imgs = doc.tags('img')
  if (imgs.length) {
    const missing = imgs.filter(a => !('alt' in a)).length
    const ratio = missing / imgs.length
    add('alt', 'google', 4, missing === 0 ? 'ok' : ratio <= 0.2 ? 'warn' : 'ko', { missing, total: imgs.length })
  }

  const htmlTag = doc.tags('html')[0] || {}
  add('lingua', 'google', 2, (htmlTag.lang || '').trim() ? 'ok' : 'ko')

  const ld = doc.jsonLd.join('\n')
  add('dati_strutturati', 'google', 3, doc.jsonLd.length && BUSINESS_TYPES.test(ld) ? 'ok' : doc.jsonLd.length ? 'warn' : 'ko')

  if (f.sitemap === true || f.sitemap === false) add('sitemap', 'google', 2, f.sitemap ? 'ok' : 'warn')

  const robots = `${meta(doc, 'robots') || ''} ${meta(doc, 'googlebot') || ''} ${h['x-robots-tag'] || ''}`
  add('indicizzazione', 'google', 4, /noindex/i.test(robots) ? 'ko' : 'ok')

  const ogT = meta(doc, 'og:title')
  const ogI = meta(doc, 'og:image')
  add('social', 'google', 2, ogT && ogI ? 'ok' : ogT || ogI ? 'warn' : 'ko')

  // Speed
  const ms = Math.round(f.ms || 0)
  add('risposta', 'velocita', 6, ms < 800 ? 'ok' : ms < 2000 ? 'warn' : 'ko', { ms })
  const kb = Math.round((f.bytes || 0) / 1024)
  add('peso', 'velocita', 4, kb < 150 ? 'ok' : kb < 500 ? 'warn' : 'ko', { kb })
  if ((f.bytes || 0) >= 4096) add('compressione', 'velocita', 3, /gzip|br|deflate|zstd/i.test(h['content-encoding'] || '') ? 'ok' : 'ko')
  if (imgs.length > 5) {
    const lazy = imgs.filter(a => (a.loading || '').toLowerCase() === 'lazy' || 'data-src' in a || 'data-lazy-src' in a).length
    add('immagini_lazy', 'velocita', 2, lazy ? 'ok' : 'warn', { total: imgs.length, lazy }, lazy ? 2 : 0)
  }
  if ((f.redirects ?? 0) > 1) add('redirect_catena', 'velocita', 2, 'warn', { n: f.redirects }, 0)

  // Contacts and rules
  const hrefs = doc.tags('a').map(a => (a.href || '').trim())
  const hasTel = hrefs.some(x => /^tel:/i.test(x))
  const hasWa = hrefs.some(x => /^(https?:\/\/)?(wa\.me|api\.whatsapp\.com|web\.whatsapp\.com|chat\.whatsapp\.com)\b|^whatsapp:/i.test(x))
  const phoneText = /(\+39[\s.]?)?\b(3\d{2}|0\d{1,3})[\s./-]?\d{3,4}[\s.-]?\d{3,4}\b/.test(doc.text)
  add('telefono_cliccabile', 'contatti', 5, hasTel || hasWa ? 'ok' : phoneText ? 'warn' : 'ko', { whatsapp: hasWa, tel: hasTel })

  const hasForm = /<form\b/i.test(doc.clean)
  const hasMail = hrefs.some(x => /^mailto:/i.test(x))
  add('scrivere', 'contatti', 3, hasForm || hasMail ? 'ok' : 'ko', { form: hasForm, mail: hasMail })

  const privacy =
    doc.pairs('a').some(a => /privacy|informativa|cookie|iubenda/i.test(`${a.attrs.href || ''} ${a.text}`)) ||
    /iubenda|cookiebot|cookieyes|complianz/i.test(f.html || '')
  add('privacy', 'contatti', 4, privacy ? 'ok' : 'ko')

  const years: number[] = []
  doc.text.replace(/(?:©|\(c\)|copyright)[^0-9]{0,30}((?:19|20)\d{2})(?:\s*[-–—]\s*((?:19|20)\d{2}))?/gi, (_, a: string, b?: string) => {
    years.push(Number(b || a))
    return ''
  })
  if (years.length) {
    const year = Math.max(...years)
    const fresh = year >= now.getFullYear() - 1
    add('aggiornato', 'contatti', 3, fresh ? 'ok' : 'warn', { year }, fresh ? 3 : 0)
  }

  const piva =
    /(p(?:artita)?\.?\s*i\.?\s*v\.?\s*a\.?|vat(?:\s*(?:number|no\.?|id))?|c\.?\s*f\.?\s*(?:e|\/)\s*p\.?\s*iva)\s*[:.\-n°#]*\s*(it\s*)?\d{11}\b/i.test(doc.text)
  add('partita_iva', 'contatti', 2, piva ? 'ok' : 'warn', {}, piva ? 2 : 0)

  const generator = meta(doc, 'generator')
  return { checks, title: title.slice(0, 120), generator: generator ? generator.slice(0, 60) : null }
}

// --- More pages (choice 2A: the home page and up to 50 pages) ---------------------------------------------------

export type PageFacts = {
  url: string
  status: number
  ms: number
  title: string | null
  description: string | null
  h1: number
  noindex: boolean
  canonical: string | null
  /** Links of the page to pages of the same site that answered with an error. */
  error?: string
}
export type BrokenLink = { url: string; from: string; status: number | string; external: boolean }
export type SiteFacts = { home: string; pages: PageFacts[]; broken: BrokenLink[]; robotsBlocksAll: boolean | null }

const short = (u: string) => {
  try {
    const x = new URL(u)
    return x.pathname + x.search
  } catch {
    return u
  }
}

function duplicates(pages: PageFacts[], key: 'title' | 'description'): { value: string; pages: string[] }[] {
  const by = new Map<string, string[]>()
  for (const p of pages) {
    const v = p[key]?.trim().toLowerCase()
    if (v) by.set(v, [...(by.get(v) ?? []), p.url])
  }
  return [...by.entries()]
    .filter(([, list]) => list.length > 1)
    .map(([value, list]) => ({ value: value.slice(0, 120), pages: list.slice(0, 10).map(short) }))
    .slice(0, 10)
}

/** The checks on the pages seen besides the home page. */
export function siteChecks(s: SiteFacts): SeoCheck[] {
  const { checks, add } = collector()
  const ok = s.pages.filter(p => p.status >= 200 && p.status < 300)
  const others = ok.filter(p => p.url !== s.home)

  if (s.robotsBlocksAll !== null) add('robots', 'google', 5, s.robotsBlocksAll ? 'ko' : 'ok')
  if (s.pages.length > 1 || s.broken.length) {
    const inner = s.broken.filter(b => !b.external)
    const outer = s.broken.filter(b => b.external)
    const list = [...inner, ...outer].slice(0, 20).map(b => ({ url: b.url, from: short(b.from), status: b.status }))
    add('link_rotti', 'google', 5, inner.length ? 'ko' : outer.length ? 'warn' : 'ok', { n: inner.length, external: outer.length, list })
  }
  if (others.length) {
    const dupT = duplicates(ok, 'title')
    add('titoli_doppi', 'google', 3, dupT.length ? 'warn' : 'ok', { groups: dupT }, dupT.length ? 0 : 3)
    const dupD = duplicates(ok, 'description')
    add('descrizioni_doppie', 'google', 2, dupD.length ? 'warn' : 'ok', { groups: dupD }, dupD.length ? 0 : 2)
    const noH1 = others.filter(p => p.h1 === 0)
    add('pagine_senza_h1', 'google', 2, noH1.length === 0 ? 'ok' : noH1.length <= others.length / 5 ? 'warn' : 'ko', {
      n: noH1.length,
      total: others.length,
      pages: noH1.slice(0, 10).map(p => short(p.url)),
    })
    const noTitle = others.filter(p => !p.title || !p.description)
    add('pagine_senza_descrizione', 'google', 2, noTitle.length === 0 ? 'ok' : noTitle.length <= others.length / 5 ? 'warn' : 'ko', {
      n: noTitle.length,
      total: others.length,
      pages: noTitle.slice(0, 10).map(p => short(p.url)),
    })
    const hidden = others.filter(p => p.noindex)
    add(
      'pagine_noindex',
      'google',
      2,
      hidden.length ? 'warn' : 'ok',
      { n: hidden.length, pages: hidden.slice(0, 10).map(p => short(p.url)) },
      hidden.length ? 0 : 2,
    )
    const slow = others.filter(p => p.ms >= 2000)
    add('pagine_lente', 'velocita', 3, slow.length === 0 ? 'ok' : slow.length <= others.length / 5 ? 'warn' : 'ko', {
      n: slow.length,
      total: others.length,
      pages: slow.slice(0, 10).map(p => short(p.url)),
    })
  }
  const host = (u: string) => {
    try {
      return new URL(u).hostname.replace(/^www\./, '')
    } catch {
      return ''
    }
  }
  const wrongCanonical = ok.filter(p => p.canonical && host(p.canonical) && host(p.canonical) !== host(s.home))
  if (ok.some(p => p.canonical))
    add('canonical', 'google', 2, wrongCanonical.length ? 'ko' : 'ok', { n: wrongCanonical.length, pages: wrongCanonical.slice(0, 10).map(p => short(p.url)) })
  return checks
}

// --- Google PageSpeed (choice 3A) -------------------------------------------------------------------------------

export type PageSpeedFacts = { score: number; lcp: string | null; cls: string | null; inp: string | null; field: boolean }

export function pageSpeedCheck(p: PageSpeedFacts): SeoCheck {
  return {
    id: 'pagespeed',
    cat: 'velocita',
    weight: 10,
    status: p.score >= 90 ? 'ok' : p.score >= 50 ? 'warn' : 'ko',
    earned: Math.round(p.score / 10),
    data: { ...p },
  }
}

// --- Score, order, comparison -----------------------------------------------------------------------------------

export type SeoScore = { total: number; byGroup: Record<SeoGroup, number | null> }

/** Points earned on the points of the checks that could be done. */
export function scoreOf(checks: SeoCheck[]): SeoScore {
  const sum = (arr: SeoCheck[], k: 'weight' | 'earned') => arr.reduce((n, c) => n + c[k], 0)
  const tot = sum(checks, 'weight')
  const byGroup = Object.fromEntries(
    SEO_GROUPS.map(cat => {
      const cs = checks.filter(c => c.cat === cat)
      const w = sum(cs, 'weight')
      return [cat, w ? Math.round((sum(cs, 'earned') / w) * 100) : null]
    }),
  ) as SeoScore['byGroup']
  return { total: tot ? Math.round((sum(checks, 'earned') / tot) * 100) : 0, byGroup }
}

/** Serious problems: they make the site invisible or unsafe, whatever their weight. */
export const SERIOUS = new Set(['https', 'indicizzazione', 'robots', 'viewport'])

/** The problems first by what they cost (ko before warn, then the points lost), then the checks that are fine. */
export function problemsFirst(checks: SeoCheck[]): { problems: SeoCheck[]; fine: SeoCheck[] } {
  const lost = (c: SeoCheck) => c.weight - c.earned + (c.status === 'ko' ? 100 : 0) + (SERIOUS.has(c.id) && c.status === 'ko' ? 1000 : 0)
  const problems = checks.filter(c => c.status !== 'ok').sort((a, b) => lost(b) - lost(a) || a.id.localeCompare(b.id))
  return { problems, fine: checks.filter(c => c.status === 'ok') }
}

export type SeoComparison = { delta: number; fixed: string[]; added: string[]; worse: string[] }

/** What changed from the analysis before: score up or down, problems solved, new ones, ones that got worse. */
export function compareScans(before: { score: number; checks: SeoCheck[] }, now: { score: number; checks: SeoCheck[] }): SeoComparison {
  const prev = new Map(before.checks.map(c => [c.id, c.status]))
  const rank = { ok: 0, warn: 1, ko: 2 } as const
  const fixed: string[] = []
  const added: string[] = []
  const worse: string[] = []
  for (const c of now.checks) {
    const p = prev.get(c.id)
    if (p === undefined) {
      if (c.status !== 'ok') added.push(c.id)
      continue
    }
    if (p !== 'ok' && c.status === 'ok') fixed.push(c.id)
    else if (p === 'ok' && c.status !== 'ok') added.push(c.id)
    else if (rank[c.status] > rank[p]) worse.push(c.id)
  }
  return { delta: now.score - before.score, fixed, added, worse }
}

/** Whether a new analysis deserves a warning to the owner (task 3): 10 points down or a serious problem appeared. */
export function needsWarning(c: SeoComparison): boolean {
  return c.delta <= -10 || [...c.added, ...c.worse].some(id => SERIOUS.has(id))
}

/** The facts of one inner page, from its HTML. */
export function pageFacts(url: string, status: number, ms: number, html: string, headers: Record<string, string | string[] | undefined> = {}): PageFacts {
  const doc = parseHtml(html)
  const h = lowerHeaders(headers)
  const robots = `${meta(doc, 'robots') || ''} ${meta(doc, 'googlebot') || ''} ${h['x-robots-tag'] || ''}`
  const canonical = doc.tags('link').find(a => (a.rel || '').toLowerCase() === 'canonical')?.href || null
  let abs: string | null = null
  if (canonical)
    try {
      abs = new URL(canonical, url).href
    } catch {
      abs = null
    }
  return {
    url,
    status,
    ms: Math.round(ms),
    title: doc.pairs('title')[0]?.text.slice(0, 200) || null,
    description: meta(doc, 'description')?.slice(0, 300) || null,
    h1: doc.pairs('h1').length,
    noindex: /noindex/i.test(robots),
    canonical: abs,
  }
}

/** robots.txt: whether it blocks the whole site for every robot, and the paths it closes to them. */
export function readRobots(txt: string): { blocksAll: boolean; disallow: string[]; sitemaps: string[] } {
  const groups: { agents: string[]; disallow: string[]; allow: string[] }[] = []
  const sitemaps: string[] = []
  let current: (typeof groups)[number] | null = null
  let lastWasAgent = false
  for (const line of txt.split(/\r?\n/)) {
    const clean = line.replace(/#.*/, '').trim()
    const m = clean.match(/^([a-z-]+)\s*:\s*(.*)$/i)
    if (!m) continue
    const key = m[1].toLowerCase()
    const value = m[2].trim()
    if (key === 'sitemap') {
      if (value) sitemaps.push(value)
      continue
    }
    if (key === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], disallow: [], allow: [] }
        groups.push(current)
      }
      current.agents.push(value.toLowerCase())
      lastWasAgent = true
      continue
    }
    lastWasAgent = false
    if (!current) continue
    if (key === 'disallow' && value) current.disallow.push(value)
    if (key === 'allow' && value) current.allow.push(value)
  }
  const star = groups.find(g => g.agents.includes('*'))
  const disallow = star?.disallow ?? []
  const blocksAll = !!star && disallow.includes('/') && !star.allow.some(a => a === '/' || a === '/$')
  return { blocksAll, disallow, sitemaps }
}

/** Whether a path is closed by the Disallow rules (simple prefixes, with * and $). */
export function disallowed(path: string, rules: string[]): boolean {
  return rules.some(r => {
    const re = new RegExp(
      '^' +
        r
          .replace(/[.+?^{}()|[\]\\]/g, '\\$&')
          .replace(/\*/g, '.*')
          .replace(/\\\$$/, '$')
          .replace(/\$$/, '$'),
    )
    return re.test(path)
  })
}
