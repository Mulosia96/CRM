'use server'

import { revalidatePath } from 'next/cache'
import type { ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import type { AutomationKind } from '@/db/schema'
import { approveIssueFor, unapproveIssueFor } from './newsletter'
import { createAutomationFor, deleteAutomationFor, duplicateAutomationFor, renameAutomationFor } from './service'

export async function approveIssue(id: string, summaryToken: string): Promise<ActionResult<null>> {
  const r = await approveIssueFor(await currentServiceCtx(), id, summaryToken)
  if (!r.ok) return r
  revalidatePath(`/campagne/${id}`)
  return { ok: true, data: null }
}

export async function unapproveIssue(id: string): Promise<ActionResult<null>> {
  const r = await unapproveIssueFor(await currentServiceCtx(), id)
  if (r.ok) revalidatePath(`/campagne/${id}`)
  return r
}

export async function createAutomation(from: { templateKey: string; listId?: string } | { blank: AutomationKind }): Promise<ActionResult<{ id: string }>> {
  const r = await createAutomationFor(await currentServiceCtx(), from)
  if (r.ok) revalidatePath('/automazioni')
  return r
}

export async function duplicateAutomation(id: string): Promise<ActionResult<{ id: string }>> {
  const r = await duplicateAutomationFor(await currentServiceCtx(), id)
  if (r.ok) revalidatePath('/automazioni')
  return r
}

export async function renameAutomation(id: string, name: string): Promise<ActionResult<null>> {
  const r = await renameAutomationFor(await currentServiceCtx(), id, name)
  if (r.ok) revalidatePath(`/automazioni/${id}`)
  return r
}

export async function deleteAutomation(id: string): Promise<ActionResult<null>> {
  const r = await deleteAutomationFor(await currentServiceCtx(), id)
  if (r.ok) revalidatePath('/automazioni')
  return r
}
