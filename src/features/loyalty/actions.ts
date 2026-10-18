'use server'

import { revalidatePath } from 'next/cache'
import type { ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import { createDeskCustomerFor, deskCustomerFor, type DeskCustomer, type NewDeskCustomer } from './desk'
import { saveProgramFor } from './program'
import type { LoyaltyProgram } from './rules'
import {
  adjustPointsFor,
  birthdayGiftFor,
  createRewardFor,
  enrollFor,
  redeemFor,
  reorderRewardsFor,
  setBirthdayFor,
  updateRewardFor,
} from './service'

function refresh() {
  revalidatePath('/', 'layout')
}

export async function enroll(contactId: string, consentSource: string): Promise<ActionResult<null>> {
  const r = await enrollFor(await currentServiceCtx(), contactId, consentSource)
  refresh()
  return r
}

export async function redeem(contactId: string, rewardId: string): Promise<ActionResult<{ ledgerId: string; points: number }>> {
  const r = await redeemFor(await currentServiceCtx(), contactId, rewardId)
  refresh()
  return r
}

export async function birthdayGift(contactId: string): Promise<ActionResult<{ rewardName: string }>> {
  const r = await birthdayGiftFor(await currentServiceCtx(), contactId)
  refresh()
  return r
}

export async function setBirthday(contactId: string, b: { day: number; month: number }): Promise<ActionResult<null>> {
  const r = await setBirthdayFor(await currentServiceCtx(), contactId, b)
  refresh()
  return r
}

export async function adjustPoints(contactId: string, delta: number, note: string): Promise<ActionResult<null>> {
  const r = await adjustPointsFor(await currentServiceCtx(), contactId, delta, note)
  refresh()
  return r
}

export async function saveProgram(p: LoyaltyProgram): Promise<ActionResult<null>> {
  const r = await saveProgramFor(await currentServiceCtx(), p)
  refresh()
  return r
}

export async function createReward(input: { name: string; cost: number }): Promise<ActionResult<{ id: string }>> {
  const r = await createRewardFor(await currentServiceCtx(), input)
  refresh()
  return r
}

export async function updateReward(id: string, input: { name: string; cost: number; active: boolean }): Promise<ActionResult<null>> {
  const r = await updateRewardFor(await currentServiceCtx(), id, input)
  refresh()
  return r
}

export async function reorderRewards(ids: string[]): Promise<ActionResult<null>> {
  const r = await reorderRewardsFor(await currentServiceCtx(), ids)
  refresh()
  return r
}

export async function getDeskCustomer(contactId: string): Promise<ActionResult<DeskCustomer>> {
  return deskCustomerFor(await currentServiceCtx(), contactId)
}

export async function createDeskCustomer(input: NewDeskCustomer): Promise<ActionResult<{ id: string }>> {
  const r = await createDeskCustomerFor(await currentServiceCtx(), input)
  refresh()
  return r
}
