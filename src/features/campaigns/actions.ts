'use server'

import { revalidatePath } from 'next/cache'
import type { Audience, CampaignKind } from '@/db/schema'
import type { EmailContent } from '@/features/email/blocks'
import type { ActionResult } from '@/lib/action-result'
import { getAppContext } from '@/lib/context'
import { currentServiceCtx } from '@/lib/service-ctx'
import { segmentFromOutcomeFor, type Outcome } from './report'
import { cancelScheduledFor, sendCampaignFor } from './send'
import { chooseContentFor, createCampaignFor, deleteCampaignFor, sendTestEmailFor, setSkipOverAdviceFor, updateCampaignFor, type ContentSource } from './service'
import { countAudienceFor, type AudienceCount } from './wizard'
import { romeLocalToUtc } from '@/lib/rome-time'

/** Step 1 of a new campaign: name, kind and event. The email is chosen in step 3. */
export async function startCampaign(input: { name: string; kind: CampaignKind; eventId?: string | null }): Promise<ActionResult<{ id: string }>> {
  const r = await createCampaignFor(await currentServiceCtx(), { name: input.name, kind: input.kind, eventId: input.eventId || undefined })
  if (r.ok) revalidatePath('/campagne')
  return r
}

export async function saveCampaignDraft(
  id: string,
  input: {
    name?: string
    kind?: CampaignKind
    eventId?: string | null
    content?: EmailContent
    audience?: Audience
    /** Step 4, Rome time ("2026-12-01T10:00"); null = as soon as it is sent. */
    plannedLocal?: string | null
  },
): Promise<ActionResult<null>> {
  const { plannedLocal, ...rest } = input
  let plannedAt: Date | null | undefined
  if (plannedLocal !== undefined) {
    if (plannedLocal !== null && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(plannedLocal)) return { ok: false, error: 'Data non valida', code: 'invalid' }
    plannedAt = plannedLocal === null ? null : romeLocalToUtc(plannedLocal)
  }
  const r = await updateCampaignFor(await currentServiceCtx(), id, { ...rest, ...(plannedAt !== undefined ? { plannedAt } : {}) })
  if (r.ok) revalidatePath(`/campagne/${id}`)
  return r
}

/** Step 3: start the email from a template or the blank page. */
export async function chooseCampaignContent(id: string, from: ContentSource): Promise<ActionResult<EmailContent>> {
  const r = await chooseContentFor(await currentServiceCtx(), id, from)
  if (r.ok) revalidatePath(`/campagne/${id}`)
  return r
}

/** Step 2: the count while choosing lists and segments. */
export async function countAudience(audience: Audience): Promise<ActionResult<AudienceCount>> {
  return countAudienceFor(await currentServiceCtx(), audience)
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
