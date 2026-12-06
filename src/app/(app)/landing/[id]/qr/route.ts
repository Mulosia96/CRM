import QRCode from 'qrcode'
import { eq } from 'drizzle-orm'
import { withUserDb } from '@/db/client'
import { accounts } from '@/db/schema'
import { getPage, publicBase } from '@/features/landing/service'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'

/**
 * The QR code of a published page (tappa 13, choice 8A), as PNG or SVG. It opens the page with utm_source=qr, so the
 * results tell the visits that came from paper.
 */
export async function GET(request: Request, ctx: RouteContext<'/landing/[id]/qr'>) {
  const { id } = await ctx.params
  const app = await getAppContext()
  if (!can(app.role, 'sites', 'view')) return new Response('Non hai accesso', { status: 403 })
  const found = await withUserDb(app.userId, async tx => {
    const page = await getPage(tx, app.account.id, id)
    const [acc] = await tx.select({ slug: accounts.publicSlug }).from(accounts).where(eq(accounts.id, app.account.id))
    return page && acc?.slug ? { page, account: acc.slug } : null
  })
  if (!found || found.page.status !== 'published') return new Response('Pubblica la pagina per avere il suo QR code', { status: 404 })
  const url = `${publicBase()}/p/${found.account}/${found.page.slug}?utm_source=qr`
  const svg = new URL(request.url).searchParams.get('formato') === 'svg'
  const file = `qr-${found.page.slug}.${svg ? 'svg' : 'png'}`
  const headers = { 'Content-Disposition': `attachment; filename="${file}"`, 'Cache-Control': 'private, no-store' }
  if (svg) {
    const body = await QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 })
    return new Response(body, { headers: { ...headers, 'Content-Type': 'image/svg+xml' } })
  }
  const png = await QRCode.toBuffer(url, { type: 'png', errorCorrectionLevel: 'M', margin: 2, width: 1024 })
  return new Response(new Uint8Array(png), { headers: { ...headers, 'Content-Type': 'image/png' } })
}
