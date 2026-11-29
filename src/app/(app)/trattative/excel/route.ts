import type { NextRequest } from 'next/server'
import { exportDealsFor } from '@/features/sales/export'
import { dealFilters } from '@/features/sales/filters'
import { getAppContext } from '@/lib/context'

/** GET /trattative/excel?percorso=&responsabile=&entro=&cerca=: the deals of the table view. */
export async function GET(request: NextRequest) {
  const { pipelineId, filters } = dealFilters(Object.fromEntries(request.nextUrl.searchParams))
  const c = await getAppContext()
  const r = await exportDealsFor({ userId: c.userId, accountId: c.account.id, role: c.role }, pipelineId, filters)
  if (!r.ok) return new Response(r.error, { status: r.code === 'forbidden' ? 403 : 404 })
  return new Response(r.data.bytes as BodyInit, {
    headers: { 'Content-Type': r.data.contentType, 'Content-Disposition': `attachment; filename="${r.data.filename}"`, 'Cache-Control': 'no-store' },
  })
}
