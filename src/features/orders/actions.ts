'use server'

import { revalidatePath } from 'next/cache'
import type { ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import { cancelOrderFor, completeOrderFor, placeOrderFor, type PlaceOrderInput, type PlacedOrder } from './with-loyalty'

function refresh() {
  revalidatePath('/', 'layout')
}

/** Orders entered in the CRM are completed at once (points credited), unless marked pending. */
export async function createOrder(input: Omit<PlaceOrderInput, 'externalId' | 'siteKeyId'>): Promise<ActionResult<PlacedOrder>> {
  const r = await placeOrderFor(await currentServiceCtx(), input)
  refresh()
  return r
}

export async function completeOrder(id: string): Promise<ActionResult<null>> {
  const r = await completeOrderFor(await currentServiceCtx(), id)
  refresh()
  return r
}

export async function cancelOrder(id: string): Promise<ActionResult<null>> {
  const r = await cancelOrderFor(await currentServiceCtx(), id)
  refresh()
  return r
}
