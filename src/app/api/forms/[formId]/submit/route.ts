import { error, readBody } from '@/features/site-api/http'
import { submitForm } from '@/features/sites/forms'
import { allowFormSubmission, clientIp } from '@/features/sites/form-limits'

// Any site may host the form: the submission carries no secret and no cookie.
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }

export function OPTIONS() {
  return new Response(null, { status: 204, headers: { ...CORS, 'Access-Control-Max-Age': '86400' } })
}

/** A visitor sends the form (limits: see allowFormSubmission). */
export async function POST(request: Request, ctx: RouteContext<'/api/forms/[formId]/submit'>) {
  const { formId } = await ctx.params
  const ip = clientIp(request)
  if (!allowFormSubmission(formId, ip)) return error('Troppi invii: riprova tra un minuto', 'rate_limited', undefined, CORS)
  const read = await readBody(request)
  if (read instanceof Response) {
    for (const [k, v] of Object.entries(CORS)) read.headers.set(k, v)
    return read
  }
  const r = await submitForm(formId, read.body, { ip })
  if (!r.ok) return error(r.error, r.code ?? 'invalid', undefined, CORS)
  return Response.json(r.data, { headers: CORS })
}
