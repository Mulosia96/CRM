import { exportProductsFor } from '@/features/products/transfer'
import { getAppContext } from '@/lib/context'

/** GET /prodotti/excel: every product, with the columns the import reads back. */
export async function GET() {
  const c = await getAppContext()
  const r = await exportProductsFor({ userId: c.userId, accountId: c.account.id, role: c.role })
  if (!r.ok) return new Response(r.error, { status: r.code === 'forbidden' ? 403 : 404 })
  return new Response(r.data.bytes as BodyInit, {
    headers: { 'Content-Type': r.data.contentType, 'Content-Disposition': `attachment; filename="${r.data.filename}"`, 'Cache-Control': 'no-store' },
  })
}
