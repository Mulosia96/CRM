'use server'

import { revalidatePath } from 'next/cache'
import type { ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import { approveIssueFor, unapproveIssueFor } from './newsletter'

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
