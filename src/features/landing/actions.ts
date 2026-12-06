'use server'

import { revalidatePath } from 'next/cache'
import type { ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import type { ReadyTemplateKey } from './templates'
import { createPageFor, deletePageFor, deleteTemplateFor, publishFor, saveAsTemplateFor, saveDraftFor, switchOffFor, type DraftInput } from './service'

export async function createPage(input: { name: string; template?: ReadyTemplateKey; templateId?: string }): Promise<ActionResult<{ id: string }>> {
  const r = await createPageFor(await currentServiceCtx(), input)
  revalidatePath('/landing')
  return r
}

export async function saveDraft(id: string, input: DraftInput): Promise<ActionResult<{ slug: string }>> {
  return saveDraftFor(await currentServiceCtx(), id, input)
}

export async function publishPage(id: string): Promise<ActionResult<{ url: string }>> {
  const r = await publishFor(await currentServiceCtx(), id)
  revalidatePath('/landing')
  revalidatePath(`/landing/${id}`)
  return r
}

export async function switchOffPage(id: string): Promise<ActionResult<null>> {
  const r = await switchOffFor(await currentServiceCtx(), id)
  revalidatePath('/landing')
  revalidatePath(`/landing/${id}`)
  return r
}

export async function deletePage(id: string): Promise<ActionResult<null>> {
  const r = await deletePageFor(await currentServiceCtx(), id)
  revalidatePath('/landing')
  return r
}

export async function saveAsTemplate(id: string, name: string): Promise<ActionResult<{ id: string }>> {
  const r = await saveAsTemplateFor(await currentServiceCtx(), id, name)
  revalidatePath('/landing/nuova')
  return r
}

export async function deleteTemplate(id: string): Promise<ActionResult<null>> {
  const r = await deleteTemplateFor(await currentServiceCtx(), id)
  revalidatePath('/landing/nuova')
  return r
}
