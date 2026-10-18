import { error, readBody } from '@/features/site-api/http'
import { submitForm } from '@/features/sites/forms'
import { rateLimit } from '@/lib/rate-limit'

// Any site may host the form: the submission carries no secret and no cookie.
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }

export function OPTIONS() {
  return new Response(null, { status: 204, headers: { ...CORS, 'Access-Control-Max-Age': '86400' } })
}

function clientIp(request: Request): string {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'sconosciuto'
}

/** A visitor sends the form: at most 10 submissions a minute per address and form. */
export async function POST(request: Request, ctx: RouteContext<'/api/forms/[formId]/submit'>) {
  const { formId } = await ctx.params
  if (!rateLimit(`form:${formId}:${clientIp(request)}`, 10, 60_000)) return error('Troppi invii: riprova tra un minuto', 'rate_limited', undefined, CORS)
  const read = await readBody(request)
  if (read instanceof Response) {
    for (const [k, v] of Object.entries(CORS)) read.headers.set(k, v)
    return read
  }
  const r = await submitForm(formId, read.body)
  if (!r.ok) return error(r.error, r.code ?? 'invalid', undefined, CORS)
  return Response.json(r.data, { headers: CORS })
}
