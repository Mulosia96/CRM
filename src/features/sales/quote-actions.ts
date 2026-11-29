'use server'

import { revalidatePath } from 'next/cache'
import type { ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import { answerQuoteFor, cancelQuoteFor, createQuoteFor, markQuoteGivenFor, newVersionFor, saveQuoteFor, type QuoteInput } from './quotes'

function refresh(id?: string, dealId?: string | null) {
  revalidatePath('/trattative/preventivi')
  if (id) revalidatePath(`/trattative/preventivi/${id}`)
  if (dealId) revalidatePath(`/trattative/${dealId}`)
}

export async function createQuote(link: {
  dealId?: string | null
  contactId?: string | null
  companyId?: string | null
}): Promise<ActionResult<{ id: string }>> {
  const r = await createQuoteFor(await currentServiceCtx(), link)
  refresh(undefined, link.dealId)
  return r
}

export async function saveQuote(id: string, input: QuoteInput) {
  const r = await saveQuoteFor(await currentServiceCtx(), id, input)
  refresh(id)
  return r
}

export async function markQuoteGiven(id: string) {
  const r = await markQuoteGivenFor(await currentServiceCtx(), id)
  refresh(id)
  return r
}

export async function answerQuote(id: string, answer: 'accepted' | 'rejected') {
  const r = await answerQuoteFor(await currentServiceCtx(), id, answer)
  refresh(id, r.ok ? r.data.dealId : null)
  return r
}

export async function newQuoteVersion(id: string) {
  const r = await newVersionFor(await currentServiceCtx(), id)
  refresh(id)
  return r
}

export async function cancelQuote(id: string) {
  const r = await cancelQuoteFor(await currentServiceCtx(), id)
  refresh(id)
  return r
}
