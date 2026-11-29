'use server'

import { revalidatePath } from 'next/cache'
import type { ActionResult } from '@/lib/action-result'
import { getAppContext } from '@/lib/context'
import { exportReportFor } from './export'
import type { ReportResult } from './run'
import { deleteReportFor, reportPeopleFor, runReportFor, saveReportFor, segmentFromReportFor, type EntityPerson, type ReportCtx } from './service'
import type { ReportSpec } from './spec'

async function rctx(): Promise<ReportCtx> {
  const c = await getAppContext()
  return { userId: c.userId, accountId: c.account.id, role: c.role, modules: c.account.modules }
}

export async function runReportAction(spec: unknown, period?: ReportSpec['period']): Promise<ActionResult<ReportResult>> {
  return runReportFor(await rctx(), spec, period)
}

export async function saveReport(
  id: string | null,
  input: { name: string; description?: string | null; spec: unknown; visibleTo?: string[] },
): Promise<ActionResult<{ id: string }>> {
  const r = await saveReportFor(await rctx(), id, input)
  revalidatePath('/report', 'layout')
  return r
}

export async function deleteReport(id: string): Promise<ActionResult<null>> {
  const r = await deleteReportFor(await rctx(), id)
  revalidatePath('/report', 'layout')
  return r
}

export async function reportPeople(
  spec: unknown,
  keys: (string | null)[],
  period?: ReportSpec['period'],
): Promise<ActionResult<{ entity: 'contact' | 'company'; people: EntityPerson[]; total: number }>> {
  return reportPeopleFor(await rctx(), spec, keys, period)
}

export async function segmentFromReport(
  spec: unknown,
  keys: (string | null)[],
  name: string,
  period?: ReportSpec['period'],
): Promise<ActionResult<{ id: string }>> {
  const r = await segmentFromReportFor(await rctx(), spec, keys, name, period)
  revalidatePath('/segmenti')
  return r
}

/** The report on screen as an Excel file, sent back as base64 for the browser to save. */
export async function exportReportAction(spec: unknown, name: string): Promise<ActionResult<{ filename: string; base64: string }>> {
  const r = await exportReportFor(await rctx(), spec, name)
  return r.ok ? { ok: true, data: { filename: r.data.filename, base64: Buffer.from(r.data.bytes).toString('base64') } } : r
}
