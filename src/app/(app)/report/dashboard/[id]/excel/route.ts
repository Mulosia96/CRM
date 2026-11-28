import type { NextRequest } from 'next/server'
import { exportDashboardFor } from '@/features/reports/export'
import { PERIOD_PRESETS, type PeriodPreset } from '@/features/reports/spec'
import { getAppContext } from '@/lib/context'

/** GET /report/dashboard/<id>/excel?periodo=30g: the whole dashboard, one sheet per tile. */
export async function GET(request: NextRequest, { params }: RouteContext<'/report/dashboard/[id]/excel'>) {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response('Dashboard non trovata', { status: 404 })
  const asked = request.nextUrl.searchParams.get('periodo')
  const period = PERIOD_PRESETS.includes(asked as PeriodPreset) ? (asked as PeriodPreset) : undefined
  const c = await getAppContext()
  const r = await exportDashboardFor({ userId: c.userId, accountId: c.account.id, role: c.role, modules: c.account.modules }, id, period)
  if (!r.ok) return new Response(r.error, { status: r.code === 'forbidden' ? 403 : r.code === 'not_found' ? 404 : 400 })
  return new Response(r.data.bytes as BodyInit, {
    headers: {
      'Content-Type': r.data.contentType,
      'Content-Disposition': `attachment; filename="${r.data.filename}"`,
      'Cache-Control': 'no-store',
    },
  })
}
