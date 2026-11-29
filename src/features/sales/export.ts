import 'server-only'
import { withUserDb } from '@/db/client'
import { recordAudit } from '@/features/audit/record'
import { toXlsxSheets } from '@/features/export/xlsx'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { listDeals, type DealFilters } from './deals'
import { listPipelines } from './pipelines'

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

/** The deals of a pipeline as an Excel file, with the same filters as the page. Recorded in the activity log. */
export async function exportDealsFor(
  ctx: ServiceCtx,
  pipelineId: string | null,
  filters: DealFilters,
): Promise<ActionResult<{ bytes: Uint8Array; filename: string; contentType: string }>> {
  const denied = requirePermission(ctx, 'sales', 'export')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const pipelines = await listPipelines(tx, ctx.accountId)
    const p = pipelines.find(x => x.id === pipelineId) ?? pipelines[0]
    if (!p) return fail('Percorso non trovato', 'not_found')
    const rows = await listDeals(tx, ctx.accountId, p.id, filters, 100_000)
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'export',
      details: { object: 'deals', name: p.name, format: 'xlsx', rows: rows.length },
    })
    const bytes = await toXlsxSheets([
      {
        name: 'Trattative',
        headers: ['Trattativa', 'Cliente', 'Fase', 'Valore', 'Chiusura prevista', 'Creata il'],
        formats: [null, null, null, 'euro', null, null],
        rows: rows.map(d => [
          d.title,
          d.customer,
          d.stageName,
          d.valueCents / 100,
          d.expectedCloseOn ? new Date(`${d.expectedCloseOn}T12:00:00`) : null,
          d.createdAt,
        ]),
      },
    ])
    return ok({ bytes, filename: `trattative-${new Date().toISOString().slice(0, 10)}.xlsx`, contentType: XLSX })
  })
}
