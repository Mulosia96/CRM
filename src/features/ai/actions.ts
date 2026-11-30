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
