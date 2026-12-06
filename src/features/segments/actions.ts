'use server'

import { revalidatePath } from 'next/cache'
import { and, eq } from 'drizzle-orm'
import { withUserDb } from '@/db/client'
import { segments } from '@/db/schema'
import { can } from '@/features/members/permissions'
import { fail, type ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import {
  addToStaticSegmentFor,
  countFilter,
  deleteSegmentFor,
  removeFromStaticSegmentFor,
  saveSegmentFor,
  segmentCandidates,
  updateSegmentFor,
  type MemberRow,
  type SegmentCount,
} from './service'
import { cleanValues, templateByKey, type TemplateValues } from './templates'
import type { FilterGroup, ObjectType } from './types'

export async function saveSegment(input: {
  name: string
  objectType: ObjectType
  kind: 'dynamic' | 'static'
  definition?: FilterGroup
  entityIds?: string[]
}): Promise<ActionResult<{ id: string }>> {
  const r = await saveSegmentFor(await currentServiceCtx(), input)
  revalidatePath('/', 'layout')
  return r
}

export async function updateSegment(id: string, input: { name: string; definition?: FilterGroup }): Promise<ActionResult<null>> {
  const r = await updateSegmentFor(await currentServiceCtx(), id, input)
  revalidatePath('/', 'layout')
  return r
}

export async function deleteSegment(id: string): Promise<ActionResult<null>> {
  const r = await deleteSegmentFor(await currentServiceCtx(), id)
  revalidatePath('/', 'layout')
  return r
}

export async function addToStaticSegment(segmentId: string, ids: string[]): Promise<ActionResult<{ added: number }>> {
  const r = await addToStaticSegmentFor(await currentServiceCtx(), segmentId, ids)
  revalidatePath('/', 'layout')
  return r
}

export async function removeFromStaticSegment(segmentId: string, ids: string[]): Promise<ActionResult<null>> {
  const r = await removeFromStaticSegmentFor(await currentServiceCtx(), segmentId, ids)
  revalidatePath('/', 'layout')
  return r
}

/** Live count of a starting point with the numbers typed (tappa 10, Task 6). */
export async function countTemplate(key: string, values: TemplateValues): Promise<SegmentCount> {
  const ctx = await currentServiceCtx()
  const t = templateByKey(key)
  const v = t && cleanValues(t, values)
  if (!t || !v || !can(ctx.role, 'segments', 'view')) return null
  return withUserDb(ctx.userId, tx => countFilter(tx, ctx.accountId, t.objectType, t.definition(v), ctx.role))
}

/** A starting point saved as a dynamic segment. */
export async function saveTemplate(key: string, values: TemplateValues, name: string): Promise<ActionResult<{ id: string }>> {
  const t = templateByKey(key)
  const v = t && cleanValues(t, values)
  if (!t || !v) return fail('Controlla i valori', 'invalid')
  return saveSegment({ name: name.trim() || t.name(v), objectType: t.objectType, kind: 'dynamic', definition: t.definition(v) })
}

/** People or companies already in the CRM to add to a static segment. */
export async function findSegmentCandidates(segmentId: string, q: string): Promise<MemberRow[]> {
  const ctx = await currentServiceCtx()
  if (!can(ctx.role, 'segments', 'edit')) return []
  return withUserDb(ctx.userId, async tx => {
    const [seg] = await tx
      .select({ objectType: segments.objectType, kind: segments.kind })
      .from(segments)
      .where(and(eq(segments.accountId, ctx.accountId), eq(segments.id, segmentId)))
    if (!seg || seg.kind !== 'static') return []
    return segmentCandidates(tx, ctx.accountId, segmentId, seg.objectType, q)
  })
}
