import { trackOpen } from '@/features/email/unsubscribe'

const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')

/** Open pixel: always the same 1×1 GIF, so a wrong token reveals nothing. */
export async function GET(_request: Request, ctx: RouteContext<'/e/o/[token]'>) {
  const { token } = await ctx.params
  await trackOpen(token).catch(() => undefined)
  return new Response(GIF, { headers: { 'Content-Type': 'image/gif', 'Cache-Control': 'no-store, max-age=0' } })
}
