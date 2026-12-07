'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { checkSwitchAccount, setAccountCookie } from '@/lib/context'
import type { ActionResult } from '@/lib/action-result'
import { requireAdmin } from './guard'
import { changePlanByAdmin, createClientAccount, giftMonth, setCustomLimits, setFreeMonths, setGrowth, suspendAccount, unsuspendAccount, updatePlan } from './service'

// Server actions of Simone's panel: a user who is not a platform admin gets a 404, like for the pages.

const done = <T>(r: ActionResult<T>, path: string) => {
  if (r.ok) revalidatePath(path)
  return r
}

export async function adminSetFreeMonths(accountId: string, months: number) {
  const a = await requireAdmin()
  return done(await setFreeMonths(a.userId, accountId, months), `/pannello/account/${accountId}`)
}

export async function adminSetGrowth(accountId: string, on: boolean) {
  const a = await requireAdmin()
  return done(await setGrowth(a.userId, accountId, on), `/pannello/account/${accountId}`)
}

export async function adminGiftMonth(accountId: string) {
  const a = await requireAdmin()
  return done(await giftMonth(a.userId, accountId), `/pannello/account/${accountId}`)
}

export async function adminSetLimits(accountId: string, limits: unknown) {
  const a = await requireAdmin()
  return done(await setCustomLimits(a.userId, accountId, limits), `/pannello/account/${accountId}`)
}

export async function adminChangePlan(accountId: string, plan: string, period: string) {
  const a = await requireAdmin()
  return done(await changePlanByAdmin(a.userId, accountId, plan, period), `/pannello/account/${accountId}`)
}

export async function adminSuspend(accountId: string, reason: string) {
  const a = await requireAdmin()
  return done(await suspendAccount(a.userId, accountId, reason), `/pannello/account/${accountId}`)
}

export async function adminUnsuspend(accountId: string) {
  const a = await requireAdmin()
  return done(await unsuspendAccount(a.userId, accountId), `/pannello/account/${accountId}`)
}

export async function adminCreateAccount(input: unknown) {
  const a = await requireAdmin()
  return done(await createClientAccount(a.userId, input), '/pannello')
}

export async function adminUpdatePlan(key: string, input: unknown) {
  await requireAdmin()
  return done(await updatePlan(key, input), '/pannello/piani')
}

/** Opens the account as support, while the owner's access lasts. */
export async function adminEnterAccount(accountId: string) {
  const a = await requireAdmin()
  const r = await checkSwitchAccount(a.userId, accountId)
  if (!r.ok) return { ok: false as const, error: 'Il titolare non ha dato accesso all’assistenza, o l’accesso è scaduto' }
  await setAccountCookie(accountId)
  redirect('/inizio')
}
