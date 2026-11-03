'use server'

import { revalidatePath } from 'next/cache'
import { fail, type ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import type { ImportKind, Mapping } from './mapping'
import { MAX_BYTES } from './parse'
import { createUploadFor, previewImportFor, runImportFor, type Preview, type Strategy, type UploadInfo } from './service'

export async function uploadImportFile(form: FormData): Promise<ActionResult<UploadInfo>> {
  const file = form.get('file')
  const kind = form.get('kind') === 'company' ? 'company' : ('contact' as ImportKind)
  if (!(file instanceof File) || file.size === 0) return fail('Scegli un file CSV o Excel', 'invalid')
  if (file.size > MAX_BYTES) return fail('Il file è più grande di 10 MB.', 'invalid')
  return createUploadFor(await currentServiceCtx(), { fileName: file.name, kind, bytes: new Uint8Array(await file.arrayBuffer()) })
}

export async function previewImport(uploadId: string, mapping: Mapping): Promise<ActionResult<Preview>> {
  return previewImportFor(await currentServiceCtx(), uploadId, mapping)
}

export async function runImport(
  uploadId: string,
  mapping: Mapping,
  strategy: Strategy,
  extraTagId?: string,
  listId?: string,
): Promise<ActionResult<{ operationId: string; created: number; updated: number; skipped: number }>> {
  const r = await runImportFor(await currentServiceCtx(), uploadId, mapping, strategy, extraTagId || undefined, listId || undefined)
  revalidatePath('/', 'layout')
  return r
}
