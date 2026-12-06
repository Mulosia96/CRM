'use server'

import { revalidatePath } from 'next/cache'
import { currentServiceCtx } from '@/lib/service-ctx'
import { saveAiSettingsFor } from './settings'

export async function saveAiSettings(input: { enabled: boolean; tone: string }) {
  const r = await saveAiSettingsFor(await currentServiceCtx(), input)
  if (r.ok) revalidatePath('/', 'layout')
  return r
}

export async function askReport(question: string) {
  const { getAppContext } = await import('@/lib/context')
  const { askReportFor } = await import('./tasks/report')
  const app = await getAppContext()
  return askReportFor({ ...(await currentServiceCtx()), modules: app.account.modules }, question)
}

export async function draftCampaign(input: { kind: 'campaign' | 'automation'; brief: string; length: 'breve' | 'media' | 'lunga' }) {
  const { draftCampaignFor } = await import('./tasks/email')
  return draftCampaignFor(await currentServiceCtx(), input)
}

export async function draftQuoteReminder(quoteId: string, brief: string) {
  const { draftQuoteReminderFor } = await import('./tasks/email')
  return draftQuoteReminderFor(await currentServiceCtx(), quoteId, brief)
}

export async function draftReply(contactId: string, brief: string) {
  const { draftReplyFor } = await import('./tasks/email')
  return draftReplyFor(await currentServiceCtx(), contactId, brief)
}

/** A draft of the assistant went into an email: one line in the register of the account. */
export async function noteDraftUsed(kind: 'campaign' | 'automation' | 'quote' | 'reply') {
  const { noteDraftUsedFor } = await import('./register')
  return noteDraftUsedFor(await currentServiceCtx(), kind)
}

export async function tidyList(text: string) {
  const { tidyListFor, tidyRowsFor } = await import('./tasks/contacts')
  const ctx = await currentServiceCtx()
  const r = await tidyListFor(ctx, text)
  if (!r.ok) return r
  const rows = await tidyRowsFor(ctx, r.data.uploadId)
  return rows.ok ? { ok: true as const, data: { uploadId: r.data.uploadId, ...rows.data } } : rows
}

export async function proposeFill(ids: string[]) {
  const { proposeFillFor } = await import('./tasks/contacts')
  return proposeFillFor(await currentServiceCtx(), ids)
}

export async function applyFill(items: { id: string; values: Record<string, string> }[]) {
  const { applyFillFor } = await import('./tasks/contacts')
  const r = await applyFillFor(await currentServiceCtx(), items)
  if (r.ok) revalidatePath('/contatti')
  return r
}

export async function readCard(form: FormData) {
  const { readCardFor } = await import('./tasks/contacts')
  const file = form.get('foto')
  if (!(file instanceof File)) return { ok: false as const, error: 'Scegli una foto' }
  return readCardFor(await currentServiceCtx(), { type: file.type, bytes: new Uint8Array(await file.arrayBuffer()) })
}

export async function saveCard(input: Parameters<typeof import('./tasks/contacts').saveCardFor>[1]) {
  const { saveCardFor } = await import('./tasks/contacts')
  const r = await saveCardFor(await currentServiceCtx(), input)
  if (r.ok) revalidatePath('/contatti')
  return r
}

export async function findDuplicates() {
  const { findDuplicatesFor } = await import('./tasks/duplicates')
  return findDuplicatesFor(await currentServiceCtx())
}

export async function proposeSegments() {
  const { proposeSegmentsFor } = await import('./tasks/segments')
  return proposeSegmentsFor(await currentServiceCtx())
}

export async function saveProposedSegments(items: { name: string; definition: import('@/features/segments/types').FilterGroup }[]) {
  const { saveProposedSegmentsFor } = await import('./tasks/segments')
  const r = await saveProposedSegmentsFor(await currentServiceCtx(), items)
  if (r.ok) revalidatePath('/segmenti')
  return r
}

export async function askHelp(input: { question: string; page: string | null; history: { role: 'user' | 'assistant'; text: string }[] }) {
  const { askHelpFor } = await import('./tasks/help')
  return askHelpFor(await currentServiceCtx(), input)
}

// Social (tappa 16, Task 4): write a post, adapt it to the other channels, ideas for the month.
export async function writePost(input: { topic: string; channels: import('@/db/schema').SocialChannel[]; length: 'breve' | 'media' | 'lunga' }) {
  const { writePostFor } = await import('./tasks/social')
  return writePostFor(await currentServiceCtx(), input)
}

export async function adaptPost(input: { text: string; to: import('@/db/schema').SocialChannel[] }) {
  const { adaptPostFor } = await import('./tasks/social')
  return adaptPostFor(await currentServiceCtx(), input)
}

export async function monthIdeas(month: string) {
  const { monthIdeasFor } = await import('./tasks/social')
  return monthIdeasFor(await currentServiceCtx(), month)
}
