import type { NextRequest } from 'next/server'
import { exportContractsFor } from '@/features/contracts/export'
import { contractFilters } from '@/features/contracts/filters'
import { getAppContext } from '@/lib/context'

/** GET /contratti/excel?stato=&tipo=&responsabile=&entro=&cerca=: the contracts of the list. */
export async function GET(request: NextRequest) {
  const c = await getAppContext()
  if (!c.account.modules.contracts) return new Response('Non trovato', { status: 404 })
  const r = await exportContractsFor(
    { userId: c.userId, accountId: c.account.id, role: c.role },
    contractFilters(Object.fromEntries(request.nextUrl.searchParams)),
  )
  if (!r.ok) return new Response(r.error, { status: r.code === 'forbidden' ? 403 : 404 })
  return new Response(r.data.bytes as BodyInit, {
    headers: { 'Content-Type': r.data.contentType, 'Content-Disposition': `attachment; filename="${r.data.filename}"`, 'Cache-Control': 'no-store' },
  })
}
