'use server'

import { revalidatePath } from 'next/cache'
import { findContacts } from '@/features/contacts/actions'
import { findCompanies } from '@/features/companies/actions'
import type { ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import { createDealFor, deleteDealFor, moveDealFor, updateDealFor, type DealInput } from './deals'

function refresh(id?: string) {
  revalidatePath('/trattative')
  if (id) revalidatePath(`/trattative/${id}`)
  revalidatePath('/inizio')
}

export async function createDeal(input: DealInput): Promise<ActionResult<{ id: string }>> {
  const r = await createDealFor(await currentServiceCtx(), input)
  refresh()
  return r
}

export async function updateDeal(id: string, input: DealInput): Promise<ActionResult<null>> {
  const r = await updateDealFor(await currentServiceCtx(), id, input)
  refresh(id)
  return r
}

export async function moveDeal(id: string, stageId: string, lostReason?: string | null) {
  const r = await moveDealFor(await currentServiceCtx(), id, stageId, lostReason)
  refresh(id)
  return r
}

export async function deleteDeal(id: string): Promise<ActionResult<null>> {
  const r = await deleteDealFor(await currentServiceCtx(), id)
  refresh(id)
  return r
}

/** People and companies to link to a deal. */
export async function findPeople(q: string): Promise<{ id: string; label: string }[]> {
  const r = await findContacts(q)
  return r.ok ? r.data : []
}

export async function findBusinesses(q: string): Promise<{ id: string; label: string }[]> {
  const r = await findCompanies(q)
  return r.ok ? r.data.map(c => ({ id: c.id, label: c.name })) : []
}
