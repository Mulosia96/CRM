'use server'

import { revalidatePath } from 'next/cache'
import { withUserDb } from '@/db/client'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import { quoteEmailDraft, sendQuoteFor } from './quote-email'
import { answerQuoteFor, cancelQuoteFor, createQuoteFor, getQuote, markQuoteGivenFor, newVersionFor, saveQuoteFor, type QuoteInput } from './quotes'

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

export async function sendQuote(id: string, input: { text: string }) {
  const r = await sendQuoteFor(await currentServiceCtx(), id, input)
  refresh(id)
  return r
}

/** Address, subject and message proposed by the "Invia al cliente" dialog. */
export async function quoteEmailDefaults(id: string): Promise<ActionResult<{ to: string | null; subject: string; text: string }>> {
  const ctx = await currentServiceCtx()
  const denied = requirePermission(ctx, 'sales', 'send')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const q = await getQuote(tx, ctx.accountId, id)
    return q ? ok(await quoteEmailDraft(tx, ctx.accountId, q)) : fail('Preventivo non trovato', 'not_found')
  })
}
