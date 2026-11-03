'use server'

import { revalidatePath } from 'next/cache'
import type { EmailContent } from '@/features/email/blocks'
import type { ActionResult } from '@/lib/action-result'
import { getAppContext } from '@/lib/context'
import { currentServiceCtx } from '@/lib/service-ctx'
import { createCampaignFor, deleteCampaignFor, sendTestEmailFor, updateCampaignFor } from './service'

export async function createCampaign(
  from: { templateKey: string } | { templateId: string } | { blank: true },
  eventId?: string,
): Promise<ActionResult<{ id: string }>> {
  const r = await createCampaignFor(await currentServiceCtx(), { from, eventId })
  if (r.ok) revalidatePath('/campagne')
  return r
}

export async function saveCampaignDraft(id: string, input: { name?: string; content?: EmailContent }): Promise<ActionResult<null>> {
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
