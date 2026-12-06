import 'server-only'
import { withUserDb } from '@/db/client'
import { recordAudit } from '@/features/audit/record'
import { toXlsxSheets } from '@/features/export/xlsx'
import { requirePermission } from '@/features/members/permissions'
import { ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { FREQUENCY_LABEL, STATE_LABEL } from './dates'
import { listContracts, type ContractFilters } from './service'

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const day = (d: string | null) => (d ? new Date(`${d}T12:00:00`) : null)

/** The contracts of the list as an Excel file, with the same filters as the page. Recorded in the activity log. */
export async function exportContractsFor(
  ctx: ServiceCtx,
  filters: ContractFilters,
): Promise<ActionResult<{ bytes: Uint8Array; filename: string; contentType: string }>> {
  const denied = requirePermission(ctx, 'sales', 'export')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const rows = await listContracts(tx, ctx.accountId, filters)
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'export',
      details: { object: 'contracts', format: 'xlsx', rows: rows.length },
    })
    const bytes = await toXlsxSheets([
      {
        name: 'Contratti',
        headers: [
          'Contratto',
          'Tipo',
          'Cliente',
          'Stato',
          'Valore',
          'Ogni quanto',
          'Valore annuo',
          'Inizio',
          'Fine',
          'Rinnovo tacito',
          'Ultimo giorno per la disdetta',
        ],
        formats: [null, null, null, null, 'euro', null, 'euro', null, null, null, null],
        rows: rows.map(c => [
          c.title,
          c.kind,
          c.customer,
          STATE_LABEL[c.state],
          c.valueCents / 100,
          FREQUENCY_LABEL[c.frequency],
          c.annualCents === null ? null : c.annualCents / 100,
          day(c.startsOn),
          day(c.endsOn),
          c.tacitRenewal ? 'Sì' : 'No',
          day(c.noticeDeadline),
        ]),
      },
    ])
    return ok({ bytes, filename: `contratti-${new Date().toISOString().slice(0, 10)}.xlsx`, contentType: XLSX })
  })
}
