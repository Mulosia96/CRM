import { trackClick } from '@/features/email/unsubscribe'

/** Click on a link of an email: counted, then on to that link. Only links that were in the email. */
export async function GET(_request: Request, ctx: RouteContext<'/e/c/[token]'>) {
  const { token } = await ctx.params
  const url = await trackClick(token).catch(() => null)
  if (!url) return new Response('Link non valido', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'no-store' } })
}
