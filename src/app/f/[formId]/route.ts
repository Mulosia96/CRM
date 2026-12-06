import { formScript } from '@/features/sites/form-script'
import { publicForm } from '@/features/sites/forms'
import { turnstileSiteKey } from '@/features/sites/form-spam'

/** Script of a pasted form (public: the form id is not a secret; only active forms answer). */
export async function GET(request: Request, ctx: RouteContext<'/f/[formId]'>) {
  const { formId } = await ctx.params
  const form = await publicForm(formId)
  const headers = { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=300' }
  if (!form) return new Response('/* Modulo non trovato o disattivato */\n', { status: 404, headers })
  const base = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') || new URL(request.url).origin
  return new Response(formScript(form, `${base}/api/forms/${form.id}/submit`, turnstileSiteKey()), { headers })
}
