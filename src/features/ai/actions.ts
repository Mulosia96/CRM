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
