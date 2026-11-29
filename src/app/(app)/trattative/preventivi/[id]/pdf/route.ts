import { withUserDb } from '@/db/client'
import { can } from '@/features/members/permissions'
import { quotePdf, quotePdfName } from '@/features/sales/quote-pdf'
import { draftSnapshot, getQuote } from '@/features/sales/quotes'
import { getAppContext } from '@/lib/context'

/** GET /trattative/preventivi/<id>/pdf: the PDF of the quote (from its snapshot once sent; a draft says "BOZZA"). */
export async function GET(_: Request, { params }: RouteContext<'/trattative/preventivi/[id]/pdf'>) {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response('Preventivo non trovato', { status: 404 })
  const c = await getAppContext()
  if (!can(c.role, 'sales', 'view')) return new Response('Il tuo ruolo non permette questa azione', { status: 403 })
  const snapshot = await withUserDb(c.userId, async tx => {
    const q = await getQuote(tx, c.account.id, id)
    if (!q) return null
    return q.snapshot ?? (await draftSnapshot(tx, c.account.id, q))
  })
  if (!snapshot) return new Response('Preventivo non trovato', { status: 404 })
  const pdf = await quotePdf(snapshot)
  return new Response(new Uint8Array(pdf), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${quotePdfName(snapshot)}"`, 'Cache-Control': 'no-store' },
  })
}
