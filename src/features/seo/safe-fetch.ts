import 'server-only'
import dns from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import zlib from 'node:zlib'

// Downloads a page of any website safely (from the site analysis of Sito-web, tappa 15 choice 8A):
// only http and https on ports 80 and 443, no user and password in the address, every connection checks the IP
// when it connects (no private networks, no localhost, no internal services of the cloud), redirects followed by
// hand and checked again, a time and size limit.

export class SeoFetchError extends Error {
  constructor(
    public code: 'url_non_valido' | 'bloccato' | 'irraggiungibile' | 'timeout' | 'certificato' | 'troppi_redirect',
    message?: string,
  ) {
    super(message || code)
  }
}

const UA = 'Mozilla/5.0 (compatible; AnalisiSitoCRM/1.0)'

// --- Public IP addresses -----------------------------------------------------------------------------------------

const v4ToInt = (ip: string) => ip.split('.').reduce((n, p) => (n << 8) + Number(p), 0) >>> 0
const V4_BLOCKED = (
  [
    ['0.0.0.0', 8],
    ['10.0.0.0', 8],
    ['100.64.0.0', 10],
    ['127.0.0.0', 8],
    ['169.254.0.0', 16],
    ['172.16.0.0', 12],
    ['192.0.0.0', 24],
    ['192.0.2.0', 24],
    ['192.168.0.0', 16],
    ['198.18.0.0', 15],
    ['198.51.100.0', 24],
    ['203.0.113.0', 24],
    ['224.0.0.0', 4],
    ['240.0.0.0', 4],
  ] as const
).map(([base, bits]) => [v4ToInt(base), (~0 << (32 - bits)) >>> 0] as const)

const isPublicV4 = (ip: string) => {
  const n = v4ToInt(ip)
  return !V4_BLOCKED.some(([base, mask]) => (n & mask) >>> 0 === base)
}

function expandV6(ip: string): number[] {
  let s = ip.toLowerCase().split('%')[0]
  const m = s.match(/(\d+\.\d+\.\d+\.\d+)$/)
  if (m) {
    const n = v4ToInt(m[1])
    s = s.slice(0, -m[1].length) + (n >>> 16).toString(16) + ':' + (n & 0xffff).toString(16)
  }
  const [head, tail] = s.split('::')
  const h = head ? head.split(':') : []
  const t = tail !== undefined ? (tail ? tail.split(':') : []) : []
  const fill = tail !== undefined ? Array(Math.max(0, 8 - h.length - t.length)).fill('0') : []
  return [...h, ...fill, ...t].map(x => parseInt(x || '0', 16))
}

function isPublicV6(ip: string): boolean {
  const g = expandV6(ip)
  if (g.length !== 8 || g.some(Number.isNaN)) return false
  if (g.every(x => x === 0)) return false
  if (g.slice(0, 7).every(x => x === 0) && g[7] === 1) return false
  const v4 = `${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`
  if (g.slice(0, 5).every(x => x === 0) && g[5] === 0xffff) return isPublicV4(v4)
  if (g.slice(0, 6).every(x => x === 0)) return isPublicV4(v4)
  if (g[0] === 0x64 && g[1] === 0xff9b) return isPublicV4(v4)
  if ((g[0] & 0xfe00) === 0xfc00) return false
  if ((g[0] & 0xffc0) === 0xfe80) return false
  if ((g[0] & 0xff00) === 0xff00) return false
  if (g[0] === 0x2001 && g[1] === 0x0db8) return false
  if (g[0] === 0x2002) return isPublicV4(`${g[1] >> 8}.${g[1] & 255}.${g[2] >> 8}.${g[2] & 255}`)
  return true
}

export function isPublicIp(ip: string): boolean {
  const v = net.isIP(ip)
  return v === 4 ? isPublicV4(ip) : v === 6 ? isPublicV6(ip) : false
}

// --- The address written by the user -----------------------------------------------------------------------------

/** For automated tests only: other ports and a name resolution that allows the local test server. */
export const _seoTest: { ports: Set<string>; lookup: typeof dns.lookup | null } = { ports: new Set(['', '80', '443']), lookup: null }

// The browser tests (e2e) run their test site on 127.0.0.1 with the port in SEO_TEST_LOCAL; never in production.
if (process.env.SEO_TEST_LOCAL && process.env.NODE_ENV !== 'production') {
  _seoTest.ports.add(process.env.SEO_TEST_LOCAL)
  _seoTest.lookup = ((_host: string, opts: dns.LookupOptions, cb: (e: null, a: unknown, f?: number) => void) =>
    opts?.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4)) as never
}

export function checkUrl(u: URL): void {
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new SeoFetchError('url_non_valido')
  if (u.username || u.password) throw new SeoFetchError('url_non_valido')
  if (!_seoTest.ports.has(u.port)) throw new SeoFetchError('bloccato')
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (!host) throw new SeoFetchError('url_non_valido')
  if (net.isIP(host)) {
    // Tests reach their local server only on 127.0.0.1: every other inner address stays blocked, also then.
    if (!isPublicIp(host) && !(_seoTest.lookup && host === '127.0.0.1')) throw new SeoFetchError('bloccato')
    return
  }
  if (!host.includes('.')) throw new SeoFetchError('url_non_valido')
  if (host === 'localhost' || /\.(localhost|local|internal|lan|home|intranet|corp)$/.test(host)) {
    if (!_seoTest.lookup) throw new SeoFetchError('bloccato')
  }
}

export function normalizeUrl(input: string): URL {
  let s = String(input || '').trim()
  if (!s || s.length > 2000) throw new SeoFetchError('url_non_valido')
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = `https://${s}`
  let u: URL
  try {
    u = new URL(s)
  } catch {
    throw new SeoFetchError('url_non_valido')
  }
  checkUrl(u)
  u.hash = ''
  return u
}

/** Resolves the name and accepts only public addresses: used by every connection. */
function safeLookup(
  hostname: string,
  options: dns.LookupOptions,
  callback: (err: Error | null, address: string | dns.LookupAddress[], family?: number) => void,
) {
  dns.lookup(hostname, { all: true, verbatim: true }, (err, addresses) => {
    if (err) return callback(err, '')
    if (!addresses.length) return callback(new SeoFetchError('irraggiungibile'), '')
    if (addresses.some(a => !isPublicIp(a.address))) return callback(new SeoFetchError('bloccato'), '')
    if (options?.all) return callback(null, addresses)
    const first = (options?.family && addresses.find(a => a.family === options.family)) || addresses[0]
    callback(null, first.address, first.family)
  })
}

export type FetchResult = {
  status: number
  headers: http.IncomingHttpHeaders
  body: string
  bytes: number
  ms: number
  truncated: boolean
  finalUrl: string
  redirects: string[]
}

type Opts = { method?: 'GET' | 'HEAD'; timeoutMs?: number; maxBytes?: number }

function request(u: URL, { method = 'GET', timeoutMs = 7000, maxBytes = 2_000_000 }: Opts = {}): Promise<Omit<FetchResult, 'finalUrl' | 'redirects'>> {
  return new Promise((resolve, reject) => {
    const lib = u.protocol === 'https:' ? https : http
    const t0 = Date.now()
    let done = false
    const end = <T>(fn: (v: T) => void, v: T) => {
      if (done) return
      done = true
      clearTimeout(timer)
      fn(v)
    }
    const req = lib.request(
      u,
      {
        method,
        lookup: (_seoTest.lookup ?? safeLookup) as never,
        headers: {
          'User-Agent': UA,
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
          'Accept-Encoding': 'gzip, deflate, br',
          'Accept-Language': 'it-IT,it;q=0.9,en;q=0.6',
        },
      },
      res => {
        const ms = Date.now() - t0
        const headers = res.headers
        const status = res.statusCode ?? 0
        if (method === 'HEAD' || (status >= 300 && status < 400)) {
          res.resume()
          return end(resolve, { status, headers, body: '', bytes: 0, ms, truncated: false })
        }
        const enc = String(headers['content-encoding'] || '')
          .toLowerCase()
          .trim()
        let stream: NodeJS.ReadableStream = res
        if (enc === 'gzip' || enc === 'x-gzip') stream = res.pipe(zlib.createGunzip())
        else if (enc === 'deflate') stream = res.pipe(zlib.createInflate())
        else if (enc === 'br') stream = res.pipe(zlib.createBrotliDecompress())
        const chunks: Buffer[] = []
        let bytes = 0
        let truncated = false
        const finish = () => {
          const buf = Buffer.concat(chunks)
          const charset = (String(headers['content-type'] || '').match(/charset=([\w-]+)/i) || [])[1]
          const body = /^(iso-8859-1|latin1|windows-1252)$/i.test(charset || '') ? buf.toString('latin1') : buf.toString('utf8')
          end(resolve, { status, headers, body, bytes: buf.length, ms, truncated })
        }
        stream.on('data', (c: Buffer) => {
          if (truncated) return
          bytes += c.length
          if (bytes > maxBytes) {
            truncated = true
            chunks.push(c.subarray(0, c.length - (bytes - maxBytes)))
            res.destroy()
            finish()
            return
          }
          chunks.push(c)
        })
        stream.on('end', finish)
        stream.on('error', (e: Error) => end(reject, new SeoFetchError('irraggiungibile', e.message)))
      },
    )
    const timer = setTimeout(() => {
      req.destroy()
      end(reject, new SeoFetchError('timeout'))
    }, timeoutMs)
    req.on('error', (e: NodeJS.ErrnoException) => {
      if (e instanceof SeoFetchError) return end(reject, e)
      if (/CERT|SSL|TLS|self.signed|altname/i.test(e.code || e.message)) return end(reject, new SeoFetchError('certificato', e.message))
      end(reject, new SeoFetchError('irraggiungibile', e.message))
    })
    req.end()
  })
}

/** A request that follows redirects (at most 5), checking every step. */
export async function safeFetch(url: URL | string, opts: Opts = {}): Promise<FetchResult> {
  let u = url instanceof URL ? url : normalizeUrl(url)
  checkUrl(u)
  const redirects: string[] = []
  for (let i = 0; i <= 5; i++) {
    const res = await request(u, opts)
    const location = res.headers.location
    if (res.status >= 300 && res.status < 400 && location) {
      if (i === 5) throw new SeoFetchError('troppi_redirect')
      let next: URL
      try {
        next = new URL(location, u)
      } catch {
        throw new SeoFetchError('irraggiungibile')
      }
      checkUrl(next)
      redirects.push(next.href)
      u = next
      continue
    }
    return { ...res, finalUrl: u.href, redirects }
  }
  throw new SeoFetchError('troppi_redirect')
}

/** Only the first step: where the http version of the site leads. */
export async function firstResponse(url: URL): Promise<{ status: number; location: string | null }> {
  checkUrl(url)
  const r = await request(url, { maxBytes: 1 })
  return { status: r.status, location: typeof r.headers.location === 'string' ? r.headers.location : null }
}
