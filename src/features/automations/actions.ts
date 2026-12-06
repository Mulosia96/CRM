'use server'

import { enrollByHandFor, type ManualResult, type ManualTarget } from './manual'
import { revalidatePath } from 'next/cache'
import type { ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import type { AutomationKind } from '@/db/schema'
import { activateFor, exitEnrollmentFor, pauseFor, resumeFor, turnOffFor } from './activate'
import { approveIssueFor, unapproveIssueFor } from './newsletter'
import { segmentFromReportFor, type Period } from './report'
import type { EmailContent } from '@/features/email/blocks'
import type { Step, ValidationError } from './schema'
import {
  createAutomationEmailFor,
  createAutomationFor,
  deleteAutomationEmailFor,
  deleteAutomationFor,
  duplicateAutomationFor,
  renameAutomationFor,
  saveAutomationEmailFor,
  saveAutomationFor,
  waitingOnRemovedFor,
  type SaveInput,
} from './service'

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

export async function saveAutomation(id: string, input: SaveInput): Promise<ActionResult<{ errors: ValidationError[]; moved: number }>> {
  const r = await saveAutomationFor(await currentServiceCtx(), id, input)
  if (r.ok) revalidatePath(`/automazioni/${id}`)
  return r
}

export async function peopleOnRemovedSteps(id: string, steps: Step[]): Promise<ActionResult<{ people: number }>> {
  return waitingOnRemovedFor(await currentServiceCtx(), id, steps)
}

export async function createAutomationEmail(automationId: string): Promise<ActionResult<{ id: string }>> {
  return createAutomationEmailFor(await currentServiceCtx(), automationId)
}

export async function saveAutomationEmail(emailId: string, input: { name: string; content: EmailContent }): Promise<ActionResult<null>> {
  return saveAutomationEmailFor(await currentServiceCtx(), emailId, input)
}

export async function deleteAutomationEmail(automationId: string, emailId: string): Promise<ActionResult<null>> {
  const r = await deleteAutomationEmailFor(await currentServiceCtx(), emailId)
  if (r.ok) revalidatePath(`/automazioni/${automationId}`)
  return r
}

export async function activateAutomation(id: string, token: string): Promise<ActionResult<null>> {
  const r = await activateFor(await currentServiceCtx(), id, token)
  if (r.ok) revalidatePath(`/automazioni/${id}`)
  return r
}

export async function setAutomationState(id: string, to: 'pause' | 'resume' | 'off'): Promise<ActionResult<{ exited: number }>> {
  const ctx = await currentServiceCtx()
  const r = to === 'pause' ? await pauseFor(ctx, id) : to === 'resume' ? await resumeFor(ctx, id) : await turnOffFor(ctx, id)
  if (r.ok) revalidatePath(`/automazioni/${id}`)
  return r
}

export async function segmentFromReport(id: string, key: string, period: Period, name: string): Promise<ActionResult<{ id: string }>> {
  const r = await segmentFromReportFor(await currentServiceCtx(), id, key, period, name)
  if (r.ok) revalidatePath('/segmenti')
  return r
}

export async function exitFromAutomation(enrollmentId: string, contactId: string): Promise<ActionResult<null>> {
  const r = await exitEnrollmentFor(await currentServiceCtx(), enrollmentId)
  if (r.ok) revalidatePath(`/contatti/${contactId}`)
  return r
}

/** "Metti in automazione" from the page of a person or the contacts list (plan tappa 11, Task 4). */
export async function enrollByHand(automationId: string, target: ManualTarget): Promise<ActionResult<ManualResult>> {
  const r = await enrollByHandFor(await currentServiceCtx(), automationId, target)
  if (r.ok) {
    revalidatePath(`/automazioni/${automationId}`)
    if ('contactIds' in target && target.contactIds.length === 1) revalidatePath(`/contatti/${target.contactIds[0]}`)
  }
  return r
}
