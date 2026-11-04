'use server'

import { revalidatePath } from 'next/cache'
import type { ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import { createListFor, deleteListFor, listFromSegmentFor, subscribeFor, unsubscribeFor, updateListFor, type SubscribeResult } from './service'

export async function createList(input: {
  name: string
  description?: string
  segmentId?: string
  mode?: 'snapshot' | 'linked'
}): Promise<ActionResult<{ id: string }>> {
  const ctx = await currentServiceCtx()
  const r = input.segmentId
    ? await listFromSegmentFor(ctx, { name: input.name, segmentId: input.segmentId, mode: input.mode ?? 'snapshot' })
    : await createListFor(ctx, input)
  if (r.ok) revalidatePath('/liste')
  return r.ok ? { ok: true, data: { id: r.data.id } } : r
}

export async function updateList(id: string, input: { name: string; description?: string }): Promise<ActionResult<null>> {
  const r = await updateListFor(await currentServiceCtx(), id, input)
  if (r.ok) revalidatePath(`/liste/${id}`)
  return r
}

export async function deleteList(id: string): Promise<ActionResult<null>> {
  const r = await deleteListFor(await currentServiceCtx(), id)
  if (r.ok) revalidatePath('/liste')
  return r
}

export async function subscribeToList(listId: string, contactIds: string[]): Promise<ActionResult<SubscribeResult>> {
  return subscribeFor(await currentServiceCtx(), listId, contactIds, 'manual')
}

export async function unsubscribeFromList(listId: string, contactId: string): Promise<ActionResult<null>> {
  return unsubscribeFor(await currentServiceCtx(), listId, contactId)
}
