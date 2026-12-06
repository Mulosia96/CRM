'use server'

import { revalidatePath } from 'next/cache'
import type { ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import { sendSeoReportFor, type SeoEmailInput } from './email'
import { analyzeSiteFor, deleteSiteFor, rescanSiteFor, scanStatusFor, updateSiteFor, type SiteInput } from './service'

function refresh(id?: string, companyId?: string | null) {
  revalidatePath('/seo')
  if (id) revalidatePath(`/seo/${id}`)
  if (companyId) revalidatePath(`/aziende/${companyId}`)
}

export async function startAnalysis(input: SiteInput): Promise<ActionResult<{ siteId: string; scanId: string }>> {
  const r = await analyzeSiteFor(await currentServiceCtx(), input)
  refresh(r.ok ? r.data.siteId : undefined, input.companyId)
  return r
}

export async function rescanSite(id: string): Promise<ActionResult<{ scanId: string }>> {
  const r = await rescanSiteFor(await currentServiceCtx(), id)
  refresh(id)
  return r
}

export async function setSiteMonthly(id: string, monthly: boolean): Promise<ActionResult<null>> {
  const r = await updateSiteFor(await currentServiceCtx(), id, { monthly })
  refresh(id)
  return r
}

export async function deleteSite(id: string): Promise<ActionResult<null>> {
  const r = await deleteSiteFor(await currentServiceCtx(), id)
  refresh()
  return r
}

export async function scanStatus(scanId: string) {
  return scanStatusFor(await currentServiceCtx(), scanId)
}

export async function sendSeoReport(id: string, input: SeoEmailInput): Promise<ActionResult<{ to: string }>> {
  return sendSeoReportFor(await currentServiceCtx(), id, input)
}
