'use server'

import { revalidatePath } from 'next/cache'
import type { TaggableType } from '@/db/schema'
import type { ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import { addTagToManyFor, createTagFor, deleteTagFor, setEntityTagsFor, updateTagFor, type Tag } from './service'

export async function createTag(input: { name: string; color: string }): Promise<ActionResult<Tag>> {
  const r = await createTagFor(await currentServiceCtx(), input)
  revalidatePath('/', 'layout')
  return r
}

export async function renameTag(id: string, input: { name: string; color: string }): Promise<ActionResult<null>> {
  const r = await updateTagFor(await currentServiceCtx(), id, input)
  revalidatePath('/', 'layout')
  return r
}

export async function deleteTag(id: string): Promise<ActionResult<null>> {
  const r = await deleteTagFor(await currentServiceCtx(), id)
  revalidatePath('/', 'layout')
  return r
}

export async function setEntityTags(entityType: TaggableType, entityId: string, tagIds: string[]): Promise<ActionResult<null>> {
  const r = await setEntityTagsFor(await currentServiceCtx(), entityType, entityId, tagIds)
  revalidatePath(entityType === 'contact' ? `/contatti/${entityId}` : `/aziende/${entityId}`)
  return r
}

export async function addTagToMany(entityType: TaggableType, entityIds: string[], tagId: string): Promise<ActionResult<{ added: number }>> {
  const r = await addTagToManyFor(await currentServiceCtx(), entityType, entityIds, tagId)
  revalidatePath(entityType === 'contact' ? '/contatti' : '/aziende')
  return r
}
