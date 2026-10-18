'use server'

import { revalidatePath } from 'next/cache'
import type { ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import {
  addToStaticSegmentFor,
  deleteSegmentFor,
  removeFromStaticSegmentFor,
  saveSegmentFor,
  updateSegmentFor,
} from './service'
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
