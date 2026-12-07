'use server'

import { revalidatePath } from 'next/cache'
import { withUserDb } from '@/db/client'
import { isPlatformAdmin } from '@/features/admin/guard'
import { accountsByOwnerEmail, giftMonth } from '@/features/admin/service'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import { deleteStudyFor, listReferrals, markGivenFor, prepareLinkFor, referralCodeFor, requestStudyFor, saveWeeklyFor } from './service'

const refresh = () => revalidatePath('/farsi-trovare')

export async function prepareLink(input: { privacyUrl: string }) {
  const r = await prepareLinkFor(await currentServiceCtx(), input)
  refresh()
  return r
}

export async function requestStudy(input: Parameters<typeof requestStudyFor>[1]) {
  const r = await requestStudyFor(await currentServiceCtx(), input)
  refresh()
  return r
}

export async function deleteStudy(id: string) {
  const r = await deleteStudyFor(await currentServiceCtx(), id)
  refresh()
  return r
}

export async function saveWeekly(input: Parameters<typeof saveWeeklyFor>[1]) {
  const r = await saveWeeklyFor(await currentServiceCtx(), input)
  refresh()
  return r
}

export async function referralCode(contactId: string) {
  const r = await referralCodeFor(await currentServiceCtx(), contactId)
  revalidatePath(`/contatti/${contactId}`)
  return r
}

export async function markGiven(id: string) {
  const r = await markGivenFor(await currentServiceCtx(), id)
  refresh()
  return r
}

/**
 * Simone's own CRM: the person who brought a customer has a CRM account (same email as its owner): one more free
 * month there, and the gift marked as given. Only for a platform admin.
 */
export async function giveMonth(id: string): Promise<ActionResult<{ account: string }>> {
  const ctx = await currentServiceCtx()
  if (!(await isPlatformAdmin(ctx.userId))) return fail('Solo dal CRM di chi vende il CRM', 'forbidden')
  const list = await withUserDb(ctx.userId, tx => listReferrals(tx, ctx.accountId))
  const r = list.find(x => x.id === id)
  if (!r || r.status !== 'earned') return fail('Il regalo non è da dare', 'conflict')
  const acc = r.referrerEmail ? (await accountsByOwnerEmail([r.referrerEmail])).get(r.referrerEmail.toLowerCase()) : undefined
  if (!acc) return fail('Questa persona non ha un account del CRM con la stessa email', 'not_found')
  const g = await giftMonth(ctx.userId, acc.id)
  if (!g.ok) return g
  // If someone marked it in the meantime the month was given anyway: nothing else to do.
  await markGivenFor(ctx, id)
  refresh()
  return ok({ account: acc.name })
}
