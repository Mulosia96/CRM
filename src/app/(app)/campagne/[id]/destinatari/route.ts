import { recipientsCsvFor } from '@/features/campaigns/report'
import { currentServiceCtx } from '@/lib/service-ctx'

const UUID = /^[0-9a-f-]{36}$/i

/** GET /campagne/<id>/destinatari: "Scarica i destinatari", name, email and outcome for Excel. */
export async function GET(_request: Request, { params }: RouteContext<'/campagne/[id]/destinatari'>) {
  const { id } = await params
  if (!UUID.test(id)) return new Response('Campagna non trovata', { status: 404 })
  const r = await recipientsCsvFor(await currentServiceCtx(), id)
  if (!r.ok) return new Response(r.error, { status: r.code === 'forbidden' ? 403 : 404 })
  return new Response(r.data.csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="destinatari.csv"',
      'Cache-Control': 'no-store',
    },
  })
}
