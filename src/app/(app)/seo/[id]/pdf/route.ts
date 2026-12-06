import { withUserDb } from '@/db/client'
import { can } from '@/features/members/permissions'
import { seoPdf, seoPdfName, seoReportData } from '@/features/seo/pdf'
import { getAppContext } from '@/lib/context'

const UUID = /^[0-9a-f-]{36}$/i

/** GET /seo/<id>/pdf[?analisi=<scan>]: the PDF of the last analysis of a site (or of the one asked), for the customer. */
export async function GET(req: Request, { params }: RouteContext<'/seo/[id]/pdf'>) {
  const { id } = await params
  const scan = new URL(req.url).searchParams.get('analisi')
  if (!UUID.test(id) || (scan && !UUID.test(scan))) return new Response('Sito non trovato', { status: 404 })
  const c = await getAppContext()
  if (!can(c.role, 'seo', 'export')) return new Response('Il tuo ruolo non permette questa azione', { status: 403 })
  const report = await withUserDb(c.userId, tx => seoReportData(tx, c.account.id, id, scan))
  if (!report) return new Response('Analisi non trovata', { status: 404 })
  const pdf = await seoPdf(report)
  return new Response(new Uint8Array(pdf), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${seoPdfName(report)}"`, 'Cache-Control': 'no-store' },
  })
}
