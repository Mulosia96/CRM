'use server'

import { revalidatePath } from 'next/cache'
import type { TaggableType } from '@/db/schema'
import type { ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import {
  bulkTagFor,
  bulkUpdateFieldFor,
  emptyFromTrashFor,
  restoreFromTrashFor,
  softDeleteFor,
  undoBulkOperationFor,
  type BulkField,
  type UndoResult,
} from './service'

function refresh() {
  revalidatePath('/', 'layout')
}

export async function softDelete(type: 'contact' | 'company', ids: string[]): Promise<ActionResult<{ operationId: string }>> {
  const r = await softDeleteFor(await currentServiceCtx(), type, ids)
  refresh()
  return r
}

export async function restoreFromTrash(type: 'contact' | 'company', ids: string[]): Promise<ActionResult<{ restored: number }>> {
  const r = await restoreFromTrashFor(await currentServiceCtx(), type, ids)
  refresh()
  return r
}

export async function emptyFromTrash(type: 'contact' | 'company', ids: string[]): Promise<ActionResult<{ removed: number }>> {
  const r = await emptyFromTrashFor(await currentServiceCtx(), type, ids)
  refresh()
  return r
}

export async function undoOperation(operationId: string): Promise<ActionResult<UndoResult>> {
  const r = await undoBulkOperationFor(await currentServiceCtx(), operationId)
  refresh()
  return r
}

export async function bulkTag(type: TaggableType, ids: string[], tagId: string): Promise<ActionResult<{ operationId: string; added: number }>> {
  const r = await bulkTagFor(await currentServiceCtx(), type, ids, tagId)
  refresh()
  return r
}

export async function bulkUpdateField(
  type: 'contact' | 'company',
  ids: string[],
  field: BulkField,
  value: string,
): Promise<ActionResult<{ operationId: string; updated: number }>> {
  const r = await bulkUpdateFieldFor(await currentServiceCtx(), type, ids, field, value)
  refresh()
  return r
}
