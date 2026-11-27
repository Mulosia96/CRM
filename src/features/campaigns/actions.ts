'use server'

import { revalidatePath } from 'next/cache'
import type { Audience } from '@/db/schema'
import type { EmailContent } from '@/features/email/blocks'
import type { ActionResult } from '@/lib/action-result'
import { getAppContext } from '@/lib/context'
import { currentServiceCtx } from '@/lib/service-ctx'
import { segmentFromOutcomeFor, type Outcome } from './report'
import { cancelScheduledFor, sendCampaignFor } from './send'
import { createCampaignFor, deleteCampaignFor, sendTestEmailFor, setSkipOverAdviceFor, updateCampaignFor } from './service'

export async function createCampaign(
  from: { templateKey: string } | { templateId: string } | { blank: true },
  eventId?: string,
): Promise<ActionResult<{ id: string }>> {
  const r = await createCampaignFor(await currentServiceCtx(), { from, eventId })
  if (r.ok) revalidatePath('/campagne')
  return r
}

export async function saveCampaignDraft(id: string, input: { name?: string; content?: EmailContent; audience?: Audience }): Promise<ActionResult<null>> {
  const r = await updateCampaignFor(await currentServiceCtx(), id, input)
  if (r.ok) revalidatePath(`/campagne/${id}`)
  return r
}

export async function deleteCampaign(id: string): Promise<ActionResult<null>> {
  const r = await deleteCampaignFor(await currentServiceCtx(), id)
  if (r.ok) revalidatePath('/campagne')
  return r
}

/** "Mandami una prova": to the address of the person signed in. */
export async function sendTestEmail(content: EmailContent): Promise<ActionResult<null>> {
  const ctx = await getAppContext()
  return sendTestEmailFor({ userId: ctx.userId, accountId: ctx.account.id, role: ctx.role }, ctx.email, content)
}

/** "Invia adesso" or "Programma" from the summary page (the token proves the summary was seen). */
export async function sendCampaign(id: string, when: { at: 'now' } | { at: string }, summaryToken: string): Promise<ActionResult<null>> {
  const r = await sendCampaignFor(await currentServiceCtx(), id, when, summaryToken)
  if (r.ok) revalidatePath('/campagne')
  return r.ok ? { ok: true, data: null } : r
}

/** "Togli queste persone dal pubblico": who is over the weekly advice is left out of this campaign. */
export async function skipOverAdvice(id: string, skip: boolean): Promise<ActionResult<null>> {
  const r = await setSkipOverAdviceFor(await currentServiceCtx(), id, skip)
  if (r.ok) revalidatePath(`/campagne/${id}/riepilogo`)
  return r
}

export async function cancelScheduled(id: string): Promise<ActionResult<null>> {
  const r = await cancelScheduledFor(await currentServiceCtx(), id)
  if (r.ok) revalidatePath(`/campagne/${id}`)
  return r
}

/** "Crea un segmento con queste persone" from the results of a campaign. */
export async function segmentFromOutcome(id: string, outcome: Outcome, name: string): Promise<ActionResult<{ id: string }>> {
  const r = await segmentFromOutcomeFor(await currentServiceCtx(), id, outcome, name)
  if (r.ok) revalidatePath('/segmenti')
  return r
}
