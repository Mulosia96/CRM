import 'server-only'
import { and, type SQL } from 'drizzle-orm'
import type { Tx } from '@/db/client'
import { FilterError } from './compile'
import { filterWhere, segmentWhere } from './service'
import type { RoleGrant } from '@/features/members/permissions'
import type { FilterGroup, ObjectType } from './types'

/** Reads ?filtro=<json> and ?segmento=<id> from a list URL. */
export function parseListParams(params: Record<string, string | string[] | undefined>): { filter: FilterGroup | null; segmentId: string | null } {
  let filter: FilterGroup | null = null
  if (typeof params.filtro === 'string') {
    try {
      const parsed = JSON.parse(params.filtro) as FilterGroup
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.conditions)) filter = parsed
    } catch {
      filter = null
    }
  }
  const segmentId = typeof params.segmento === 'string' ? params.segmento : null
  return { filter, segmentId }
}

/** WHERE for a list page; a broken filter becomes an error message instead of a crash. */
export async function listWhere(
  tx: Tx,
  accountId: string,
  objectType: ObjectType,
  filter: FilterGroup | null,
  segmentId: string | null,
  role?: RoleGrant,
): Promise<{ where?: SQL; error?: string }> {
  try {
    const parts: SQL[] = []
    if (filter && filter.conditions.length > 0) parts.push(await filterWhere(tx, accountId, objectType, filter, role))
    if (segmentId) parts.push(await segmentWhere(tx, accountId, segmentId, role))
    return { where: parts.length > 0 ? and(...parts) : undefined }
  } catch (e) {
    if (e instanceof FilterError) return { error: e.message }
    throw e
  }
}
