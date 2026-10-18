import type { NextRequest } from 'next/server'
import { exportListFor } from '@/features/export/service'
import type { FilterGroup } from '@/features/segments/types'
import { currentServiceCtx } from '@/lib/service-ctx'

function download(bytes: Uint8Array, filename: string, contentType: string) {
  return new Response(bytes as BodyInit, {
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  })
}

/** GET /esporta?object=contact|company&format=csv|xlsx&segmento=&filtro=&q=&columns=a,b */
export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams
  let filter: FilterGroup | null = null
  try {
    filter = p.get('filtro') ? (JSON.parse(p.get('filtro')!) as FilterGroup) : null
  } catch {
    return new Response('Filtro non valido', { status: 400 })
  }
  const r = await exportListFor(await currentServiceCtx(), {
    object: p.get('object') === 'company' ? 'company' : 'contact',
    format: p.get('format') === 'xlsx' ? 'xlsx' : 'csv',
    filter,
    segmentId: p.get('segmento'),
    q: p.get('q') ?? undefined,
    columns: p.get('columns')?.split(',').filter(Boolean),
  })
  if (!r.ok) return new Response(r.error, { status: r.code === 'forbidden' ? 403 : 400 })
  return download(r.data.bytes, r.data.filename, r.data.contentType)
}
