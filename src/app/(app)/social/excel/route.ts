import type { NextRequest } from 'next/server'
import { socialFilters } from '@/features/social/calendar'
import { exportPostsFor } from '@/features/social/export'
import { getAppContext } from '@/lib/context'

/** GET /social/excel?canale=&stato=&responsabile=&dal=&al=&cerca=: the posts of the list. */
export async function GET(request: NextRequest) {
  const c = await getAppContext()
  const r = await exportPostsFor({ userId: c.userId, accountId: c.account.id, role: c.role }, socialFilters(Object.fromEntries(request.nextUrl.searchParams)))
  if (!r.ok) return new Response(r.error, { status: r.code === 'forbidden' ? 403 : 404 })
  return new Response(r.data.bytes as BodyInit, {
    headers: { 'Content-Type': r.data.contentType, 'Content-Disposition': `attachment; filename="${r.data.filename}"`, 'Cache-Control': 'no-store' },
  })
}
