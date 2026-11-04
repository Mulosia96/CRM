import { oneClickUnsubscribe } from '@/features/email/unsubscribe'

/** One-click unsubscribe of Gmail and Yahoo (RFC 8058: POST with List-Unsubscribe=One-Click). */
export async function POST(_request: Request, ctx: RouteContext<'/api/email/unsubscribe/[token]'>) {
  const { token } = await ctx.params
  const r = await oneClickUnsubscribe(token)
  return new Response(r.ok ? 'OK' : r.error, { status: r.ok ? 200 : 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}
