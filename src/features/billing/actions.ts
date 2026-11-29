'use server'

import { revalidatePath } from 'next/cache'
import { currentServiceCtx } from '@/lib/service-ctx'
import type { FakePortalAction } from './fake'
import { discardHeldFor, importHeldFor } from './held'
import { choosePlanFor, fakePayFor, fakePortalFor, openPortalFor, paymentStateFor } from './service'

export async function choosePlan(plan: string, period: string, promoCode: string | null) {
  return choosePlanFor(await currentServiceCtx(), plan, period, promoCode)
}

export async function openBillingPortal() {
  return openPortalFor(await currentServiceCtx())
}

export async function fakePay(plan: string, period: string, method: string) {
  const r = await fakePayFor(await currentServiceCtx(), plan, period, method)
  if (r.ok) revalidatePath('/', 'layout')
  return r
}

export async function fakePortalAction(action: FakePortalAction) {
  const r = await fakePortalFor(await currentServiceCtx(), action)
  if (r.ok) revalidatePath('/', 'layout')
  return r
}

export async function paymentState() {
  return paymentStateFor(await currentServiceCtx())
}

export async function importHeld() {
  const r = await importHeldFor(await currentServiceCtx())
  revalidatePath('/impostazioni/siti')
  return r
}

export async function discardHeld(id: string) {
  const r = await discardHeldFor(await currentServiceCtx(), id)
  revalidatePath('/impostazioni/siti')
  return r
}
