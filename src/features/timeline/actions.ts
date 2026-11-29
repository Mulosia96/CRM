'use server'

import { revalidatePath } from 'next/cache'
import { withUserDb } from '@/db/client'
import type { TimelineEntityType } from '@/db/schema'
import { ok, type ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import { addNoteFor, deleteNoteFor, hiddenKinds, listTimeline, updateNoteFor, type TimelineItem } from './service'

function pathOf(entityType: TimelineEntityType, entityId: string) {
  return entityType === 'contact' ? `/contatti/${entityId}` : entityType === 'company' ? `/aziende/${entityId}` : `/trattative/${entityId}`
}

export async function addNote(entityType: TimelineEntityType, entityId: string, text: string): Promise<ActionResult<{ id: string }>> {
  const r = await addNoteFor(await currentServiceCtx(), entityType, entityId, text)
  revalidatePath(pathOf(entityType, entityId))
  return r
}

export async function updateNote(id: string, text: string): Promise<ActionResult<null>> {
  return updateNoteFor(await currentServiceCtx(), id, text)
}

export async function deleteNote(id: string): Promise<ActionResult<null>> {
  return deleteNoteFor(await currentServiceCtx(), id)
}

export async function loadMoreTimeline(
  entityType: TimelineEntityType,
  entityId: string,
  cursor: string,
): Promise<ActionResult<{ items: (Omit<TimelineItem, 'occurredAt'> & { occurredAt: string })[]; nextCursor: string | null }>> {
  const ctx = await currentServiceCtx()
  const page = await withUserDb(ctx.userId, tx => listTimeline(tx, ctx.accountId, entityType, entityId, cursor, hiddenKinds(ctx.role)))
  return ok({ items: page.items.map(i => ({ ...i, occurredAt: i.occurredAt.toISOString() })), nextCursor: page.nextCursor })
}
