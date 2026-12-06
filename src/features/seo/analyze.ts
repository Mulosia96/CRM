import 'server-only'
import {
  homeChecks,
  isSocial,
  pageFacts,
  pageSpeedCheck,
  readRobots,
  disallowed,
  scoreOf,
  siteChecks,
  type BrokenLink,
  type PageFacts,
  type PageSpeedFacts,
  type SeoCheck,
  type SeoScore,
} from './checks'
import { linksOf, parseHtml } from './html'
import { firstResponse, normalizeUrl, safeFetch, SeoFetchError } from './safe-fetch'

// One analysis of a site (tappa 15): the home page with the checks of the free analysis, then up to `maxPages`
// pages of the same site (from the sitemap and the links), politely, one at a time with a pause, respecting
// robots.txt; the links found are checked (the inner ones all, the outer ones up to a few); Google PageSpeed when
// the key is there (choice 3A). Stops by itself after `maxMs`.

export type SeoErrorCode = SeoFetchError['code'] | 'social' | 'errore_http' | 'non_html'
export class SeoAnalysisError extends Error {
  constructor(
    public code: SeoErrorCode,
    message?: string,
  ) {
    super(message || code)
  }
}

export type AnalysisResult = {
  finalUrl: string
  title: string
  generator: string | null
  checks: SeoCheck[]
  score: SeoScore
  pages: { url: string; status: number; ms: number }[]
  pageSpeed: PageSpeedFacts | null
  truncated: boolean
}

export type AnalyzeOpts = {
  maxPages?: number
  maxMs?: number
  pauseMs?: number
  maxExternal?: number
  pageSpeedKey?: string | null
  /** For tests: a fake PageSpeed. */
  pageSpeed?: (url: string) => Promise<PageSpeedFacts | null>
  now?: Date
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
const sameSite = (a: URL, b: URL) => a.hostname.replace(/^www\./, '') === b.hostname.replace(/^www\./, '')
const SKIP = /\.(pdf|jpe?g|png|gif|webp|svg|zip|rar|docx?|xlsx?|pptx?|mp4|mp3|avi|mov|ico|css|js|xml|json|txt)$/i

async function attempt<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p
  } catch {
    return null
  }
}

/** Google PageSpeed Insights from phone: the lab score and, when Google has them, the field Core Web Vitals. */
export async function googlePageSpeed(url: string, key: string): Promise<PageSpeedFacts | null> {
  const params = new URLSearchParams({ url, strategy: 'mobile', category: 'performance', locale: 'it', key })
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 60_000)
  try {
    const res = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${params}`, { signal: ctrl.signal })
    if (!res.ok) return null
    const data = (await res.json()) as {
      lighthouseResult?: { categories?: { performance?: { score?: number } }; audits?: Record<string, { displayValue?: string }> }
      loadingExperience?: { metrics?: Record<string, { percentile?: number }> }
    }
    const perf = data.lighthouseResult?.categories?.performance?.score
    if (typeof perf !== 'number') return null
    const audits = data.lighthouseResult?.audits ?? {}
    const field = data.loadingExperience?.metrics ?? {}
    const sec = (ms?: number) => (typeof ms === 'number' ? `${(ms / 1000).toFixed(1).replace('.', ',')} s` : null)
    const inp = field.INTERACTION_TO_NEXT_PAINT?.percentile
    const cls = field.CUMULATIVE_LAYOUT_SHIFT_SCORE?.percentile
    return {
      score: Math.round(perf * 100),
      lcp: sec(field.LARGEST_CONTENTFUL_PAINT_MS?.percentile) ?? audits['largest-contentful-paint']?.displayValue?.replace(/ /g, ' ') ?? null,
      cls: typeof cls === 'number' ? (cls / 100).toFixed(2).replace('.', ',') : (audits['cumulative-layout-shift']?.displayValue ?? null),
      inp: typeof inp === 'number' ? `${inp} ms` : null,
      field: Object.keys(field).length > 0,
    }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** The addresses of a sitemap (and of the sitemaps it lists, one level), at most `max`. */
async function sitemapUrls(start: URL, max: number, deadline: number): Promise<string[]> {
  const out: string[] = []
  const queue = [start.href]
  for (let i = 0; i < queue.length && i < 5 && out.length < max && Date.now() < deadline; i++) {
    const r = await attempt(safeFetch(queue[i], { timeoutMs: 5000, maxBytes: 1_000_000 }))
    if (!r || r.status !== 200) continue
    const locs = [...r.body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map(m => m[1].replace(/&amp;/g, '&'))
    if (/<sitemapindex\b/i.test(r.body)) queue.push(...locs.slice(0, 5))
    else out.push(...locs)
  }
  return out.slice(0, max)
}

export async function analyzeSite(input: string, opts: AnalyzeOpts = {}): Promise<AnalysisResult> {
  const maxPages = opts.maxPages ?? 50
  const deadline = Date.now() + (opts.maxMs ?? 120_000)
  const pause = opts.pauseMs ?? 300
  const maxExternal = opts.maxExternal ?? 15

  let u: URL
  try {
    u = normalizeUrl(input)
  } catch (e) {
    throw new SeoAnalysisError(e instanceof SeoFetchError ? e.code : 'url_non_valido')
  }
  if (isSocial(u.hostname)) throw new SeoAnalysisError('social')

  let home
  try {
    home = await safeFetch(u, { timeoutMs: 10_000 })
  } catch (e) {
    const typed = /^https?:\/\//i.test(input.trim())
    if (u.protocol === 'https:' && !typed && !(e instanceof SeoFetchError && e.code === 'bloccato')) {
      try {
        home = await safeFetch(new URL(u.href.replace(/^https:/, 'http:')), { timeoutMs: 8000 })
      } catch (e2) {
        throw new SeoAnalysisError(e2 instanceof SeoFetchError ? e2.code : 'irraggiungibile')
      }
    } else throw new SeoAnalysisError(e instanceof SeoFetchError ? e.code : 'irraggiungibile')
  }
  const final = new URL(home.finalUrl)
  if (isSocial(final.hostname)) throw new SeoAnalysisError('social')
  if (home.status >= 400) throw new SeoAnalysisError('errore_http', String(home.status))
  if (!/html/i.test(String(home.headers['content-type'] || 'text/html'))) throw new SeoAnalysisError('non_html')

  // robots.txt, sitemap and the http version, together
  const [robotsRes, httpRes] = await Promise.all([
    attempt(safeFetch(new URL('/robots.txt', final.origin), { timeoutMs: 4000, maxBytes: 65_536 })),
    final.protocol === 'https:' ? attempt(firstResponse(new URL(`http://${final.host}/`))) : Promise.resolve(null),
  ])
  const robots = robotsRes && robotsRes.status === 200 && !/<html/i.test(robotsRes.body) ? readRobots(robotsRes.body) : null
  const sitemapStart = robots?.sitemaps[0] ?? new URL('/sitemap.xml', final.origin).href
  const fromSitemap = await sitemapUrls(new URL(sitemapStart, final.origin), maxPages * 2, deadline)
  const hasSitemap = fromSitemap.length > 0 || (robots ? robots.sitemaps.length > 0 : false)
  let httpsRedirect: boolean | null = null
  if (httpRes && httpRes.status >= 300 && httpRes.status < 400 && httpRes.location)
    httpsRedirect = /^https:\/\//i.test(new URL(httpRes.location, `http://${final.host}/`).href)
  else if (httpRes) httpsRedirect = false

  const homeDoc = parseHtml(home.body)
  const homeResult = homeChecks(
    {
      finalUrl: home.finalUrl,
      headers: home.headers,
      html: home.body,
      bytes: home.bytes,
      ms: home.ms,
      truncated: home.truncated,
      sitemap: hasSitemap,
      httpRedirectsToHttps: httpsRedirect,
      redirects: home.redirects.length,
      now: opts.now,
    },
    homeDoc,
  )

  // The pages of the site, one at a time
  const pages: PageFacts[] = [pageFacts(final.href, home.status, home.ms, home.body, home.headers)]
  const seen = new Set<string>([final.href])
  const linkFrom = new Map<string, string>()
  const outer = new Map<string, string>()
  const queue: string[] = []
  const enqueue = (href: string, from: string) => {
    let x: URL
    try {
      x = new URL(href)
    } catch {
      return
    }
    x.hash = ''
    if (!sameSite(x, final)) {
      if (!outer.has(x.href)) outer.set(x.href, from)
      return
    }
    if (SKIP.test(x.pathname)) return
    if (robots && disallowed(x.pathname + x.search, robots.disallow)) return
    if (seen.has(x.href)) return
    seen.add(x.href)
    linkFrom.set(x.href, from)
    queue.push(x.href)
  }
  for (const l of linksOf(homeDoc, final.href)) enqueue(l, final.href)
  for (const l of fromSitemap) enqueue(l, 'sitemap.xml')

  const broken: BrokenLink[] = []
  let truncated = false
  while (queue.length && pages.length < maxPages) {
    if (Date.now() > deadline) {
      truncated = true
      break
    }
    const next = queue.shift()!
    await sleep(pause)
    let r
    try {
      r = await safeFetch(next, { timeoutMs: 8000, maxBytes: 1_000_000 })
    } catch (e) {
      broken.push({ url: next, from: linkFrom.get(next) ?? final.href, status: e instanceof SeoFetchError ? e.code : 'irraggiungibile', external: false })
      continue
    }
    if (r.status >= 400) {
      broken.push({ url: next, from: linkFrom.get(next) ?? final.href, status: r.status, external: false })
      continue
    }
    if (!/html/i.test(String(r.headers['content-type'] || 'text/html'))) continue
    const landed = new URL(r.finalUrl)
    if (!sameSite(landed, final)) continue
    pages.push(pageFacts(r.finalUrl, r.status, r.ms, r.body, r.headers))
    if (r.finalUrl !== next) seen.add(r.finalUrl)
    for (const l of linksOf(parseHtml(r.body), r.finalUrl)) enqueue(l, r.finalUrl)
  }
  if (queue.length) truncated = true

  // A few links to other sites (HEAD, then GET if HEAD is refused)
  for (const [href, from] of [...outer.entries()].filter(([h]) => !isSocial(new URL(h).hostname)).slice(0, maxExternal)) {
    if (Date.now() > deadline) break
    let status: number | string | null = null
    try {
      const h = await safeFetch(href, { method: 'HEAD', timeoutMs: 5000 })
      status = h.status === 405 || h.status === 403 ? (await safeFetch(href, { timeoutMs: 5000, maxBytes: 1 })).status : h.status
    } catch (e) {
      status = e instanceof SeoFetchError && e.code !== 'bloccato' ? e.code : null
    }
    if (status !== null && (typeof status === 'string' || status >= 404)) broken.push({ url: href, from, status, external: true })
  }

  const checks = [...homeResult.checks, ...siteChecks({ home: final.href, pages, broken, robotsBlocksAll: robots ? robots.blocksAll : null })]
  const speed = opts.pageSpeed ? await opts.pageSpeed(final.href) : opts.pageSpeedKey ? await googlePageSpeed(final.href, opts.pageSpeedKey) : null
  if (speed) checks.push(pageSpeedCheck(speed))

  return {
    finalUrl: final.href,
    title: homeResult.title,
    generator: homeResult.generator,
    checks,
    score: scoreOf(checks),
    pages: pages.map(p => ({ url: p.url, status: p.status, ms: p.ms })),
    pageSpeed: speed,
    truncated,
  }
}
