import { createHmac, timingSafeEqual } from 'node:crypto'

/** What a link in an email points to: message id, purpose (o = open, c = click, u = unsubscribe, k = confirm), link index. */
export type TokenPayload = { m: string; l?: number; p: 'o' | 'c' | 'u' | 'k' }

const DEV_SECRET = 'solo-per-sviluppo-e-test-non-usare-online-0123456789'

function secretFromEnv(): string {
  const s = process.env.EMAIL_LINK_SECRET
  if (s && s.length >= 32) return s
  if (process.env.NODE_ENV === 'production') throw new Error('EMAIL_LINK_SECRET mancante o troppo corto (almeno 32 caratteri)')
  return DEV_SECRET
}

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url')
const mac = (data: string, secret: string) => createHmac('sha256', secret).update(data).digest().subarray(0, 16)

/** Signed, opaque token for the links of an email: nobody can forge one for another message or another link. */
export function signToken(payload: TokenPayload, secret = secretFromEnv()): string {
  const data = b64(JSON.stringify(payload))
  return `${data}.${b64(mac(data, secret))}`
}

export function readToken(token: string, secret = secretFromEnv()): TokenPayload | null {
  const [data, sig, extra] = token.split('.')
  if (!data || !sig || extra !== undefined) return null
  const expected = mac(data, secret)
  const given = Buffer.from(sig, 'base64url')
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  try {
    const p = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as TokenPayload
    if (typeof p.m !== 'string' || !['o', 'c', 'u', 'k'].includes(p.p) || (p.l !== undefined && !Number.isInteger(p.l))) return null
    return p
  } catch {
    return null
  }
}

/** Public address used in the links of the emails (the worker has no request to read it from). */
export function mailBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '')
}
