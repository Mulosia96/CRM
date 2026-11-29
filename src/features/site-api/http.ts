import 'server-only'
import { accountWritable, SITE_READ_ONLY_MESSAGE } from '@/features/billing/writable'
import { authenticateSiteKey } from '@/features/sites/service'
import type { ActionErrorCode, ActionResult } from '@/lib/action-result'
import { rateLimit } from '@/lib/rate-limit'
import type { Site } from './contacts'

const MAX_BODY_BYTES = 100 * 1024
const PER_MINUTE = 120

export type ApiCode = ActionErrorCode | 'unauthorized' | 'rate_limited' | 'account_read_only'

export const STATUS: Record<ApiCode, number> = {
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  invalid: 400,
  conflict: 409,
  rate_limited: 429,
  account_read_only: 403,
}

export function error(message: string, code: ApiCode, status = STATUS[code], headers?: HeadersInit): Response {
  return Response.json({ error: message, code }, { status, headers })
}

/** JSON body, at most 100 KB. Undefined for requests without a body (GET). */
export async function readBody(request: Request): Promise<{ body: unknown } | Response> {
  if (request.method === 'GET' || request.method === 'HEAD') return { body: undefined }
  const declared = Number(request.headers.get('content-length') ?? 0)
  if (declared > MAX_BODY_BYTES) return error('La richiesta è troppo grande (massimo 100 KB)', 'invalid', 413)
  // Read piece by piece and stop past the limit: a body without length is never held whole in memory.
  const chunks: Uint8Array[] = []
  let size = 0
  if (request.body) {
    const reader = request.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_BODY_BYTES) {
        await reader.cancel()
        return error('La richiesta è troppo grande (massimo 100 KB)', 'invalid', 413)
      }
      chunks.push(value)
    }
  }
  if (size === 0) return { body: {} }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const c of chunks) {
    bytes.set(c, offset)
    offset += c.byteLength
  }
  try {
    return { body: JSON.parse(new TextDecoder().decode(bytes)) }
  } catch {
    return error('Il corpo della richiesta non è JSON valido', 'invalid')
  }
}

/**
 * Every /api/v1 request: checks the site key (401), 120 requests a minute per key (429),
 * the body (413, 400), then turns the ActionResult into the HTTP status and JSON.
 */
export async function withSite<T>(
  request: Request,
  handler: (site: Site, body: unknown) => Promise<ActionResult<T>>,
  okStatus: number | ((data: T) => number) = 200,
): Promise<Response> {
  const site = await authenticateSiteKey(request.headers.get('authorization'))
  if (!site) return error('Chiave del sito mancante, sbagliata o revocata', 'unauthorized')
  if (!rateLimit(`site:${site.keyId}`, PER_MINUTE, 60_000)) return error('Troppe richieste: riprova tra un minuto', 'rate_limited')
  // Read-only (plan tappa 8, Task 5): the site still reads (points, program), but writes nothing.
  if (request.method !== 'GET' && request.method !== 'HEAD' && !(await accountWritable(site.accountId)))
    return error(SITE_READ_ONLY_MESSAGE, 'account_read_only')
  const read = await readBody(request)
  if (read instanceof Response) return read
  try {
    const r = await handler(site, read.body)
    if (!r.ok) return error(r.error, r.code ?? 'invalid')
    return Response.json(r.data, { status: typeof okStatus === 'function' ? okStatus(r.data) : okStatus })
  } catch (e) {
    console.error('site api', request.method, new URL(request.url).pathname, e)
    return Response.json({ error: 'Errore del CRM: riprova più tardi', code: 'internal' }, { status: 500 })
  }
}
