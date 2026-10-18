import { buildAccountExportFor } from '@/features/export/service'
import { currentServiceCtx } from '@/lib/service-ctx'

/** GET /esporta/account: zip with every table of the account (owner only). */
export async function GET() {
  const r = await buildAccountExportFor(await currentServiceCtx())
  if (!r.ok) return new Response(r.error, { status: r.code === 'forbidden' ? 403 : 400 })
  return new Response(r.data.bytes as BodyInit, {
    headers: {
      'Content-Type': r.data.contentType,
      'Content-Disposition': `attachment; filename="${r.data.filename}"`,
      'Cache-Control': 'no-store',
    },
  })
}
