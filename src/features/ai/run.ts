import 'server-only'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { accounts, type AiTask } from '@/db/schema'
import { accountWritable } from '@/features/billing/writable'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { finishUse, releaseUse, reserveCredits } from './credits'
import { AiError, aiErrorMessage } from './errors'
import { aiAvailable, askStructured, type StructuredRequest } from './provider'

// The rules of every job of the assistant (plan tappa 9, Task 2): the caller has checked the permission of the
// thing that changes; here: assistant on, account writable when the job proposes changes, credits booked, then the
// AI, then the credits counted or given back. The answer is only a proposal: the caller checks it again.

export const AI_OFF_MESSAGE = 'L’assistente è spento per questa attività: lo riaccende il titolare in Impostazioni → Assistente IA.'
export const AI_READ_ONLY_MESSAGE = 'Il CRM è in sola lettura: l’assistente non può proporre modifiche.'

/** Whether the owner left the assistant on (on by default). */
export async function aiEnabledFor(accountId: string): Promise<boolean> {
  const [a] = await adminDb.select({ ai: accounts.ai }).from(accounts).where(eq(accounts.id, accountId))
  return a?.ai.enabled !== false
}

export async function toneOf(accountId: string): Promise<string> {
  const [a] = await adminDb.select({ ai: accounts.ai }).from(accounts).where(eq(accounts.id, accountId))
  return a?.ai.tone?.trim() ?? ''
}

export type AiJob<T> = {
  task: AiTask
  credits: number
  /** The job proposes changes to data (not for help, reports and drafts). */
  proposesChanges: boolean
  request: Omit<StructuredRequest<T>, 'task'>
  /**
   * The CRM checks the proposal (catalogue, permissions, limits): an error sentence refuses it and gives the
   * credits back, because the user got nothing.
   */
  check?: (data: T) => Promise<string | null> | string | null
}

export async function runAiTask<T>(ctx: ServiceCtx, job: AiJob<T>): Promise<ActionResult<T>> {
  if (!aiAvailable()) return fail(aiErrorMessage('not_configured'), 'forbidden')
  if (job.task !== 'help' && !(await aiEnabledFor(ctx.accountId))) return fail(AI_OFF_MESSAGE, 'forbidden')
  if (job.proposesChanges && (ctx.role.readOnly || !(await accountWritable(ctx.accountId)))) return fail(AI_READ_ONLY_MESSAGE, 'forbidden')
  const booked = await reserveCredits(ctx.accountId, ctx.userId, job.task, job.credits, ctx.role.owner)
  if (!booked.ok) return booked
  try {
    const { data, use } = await askStructured({ ...job.request, task: job.task })
    const refused = job.check ? await job.check(data) : null
    if (refused) {
      await releaseUse(booked.data.id, use)
      return fail(refused, 'invalid')
    }
    await finishUse(booked.data.id, use)
    return ok(data)
  } catch (e) {
    await releaseUse(booked.data.id)
    if (e instanceof AiError) return fail(aiErrorMessage(e.kind), 'invalid')
    throw e
  }
}
