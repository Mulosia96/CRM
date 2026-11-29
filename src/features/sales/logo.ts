import 'server-only'
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'

// The logo of the business for the PDF of a quote: fetched once, when the quote is issued, and kept in its snapshot.
// Only https, only public addresses, at most 1 MB, PNG or JPEG (what the PDF can draw). Any problem: no logo.

const MAX = 1024 * 1024

function privateAddress(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase()
    return v === '::1' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v.startsWith('::ffff:') || v === '::'
  }
  const [a, b] = ip.split('.').map(Number)
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224
  )
}

export async function fetchLogo(url: string | null): Promise<string | null> {
  if (!url) return null
  try {
    if (url.startsWith('data:image/png;base64,') || url.startsWith('data:image/jpeg;base64,')) return url.length <= MAX * 1.4 ? url : null
    const u = new URL(url)
    if (u.protocol !== 'https:') return null
    const addresses = await lookup(u.hostname, { all: true })
    if (addresses.length === 0 || addresses.some(a => privateAddress(a.address))) return null
    const res = await fetch(u, { redirect: 'error', signal: AbortSignal.timeout(4000) })
    const type = res.headers.get('content-type')?.split(';')[0].trim()
    if (!res.ok || (type !== 'image/png' && type !== 'image/jpeg')) return null
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length > MAX) return null
    return `data:${type};base64,${buf.toString('base64')}`
  } catch {
    return null
  }
}
