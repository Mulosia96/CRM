import { toPivot } from '@/components/reports/shape'
import type { ColumnFormat, Sheet } from '@/features/export/xlsx'
import type { Unit } from './catalog'
import type { ReportResult } from './run'
import type { ReportSpec } from './spec'

const FORMAT: Record<Unit, ColumnFormat> = { euro: 'euro', percent: 'percent', count: 'count', number: 'number' }

/**
 * The sheet of a report (plan tappa 6, Task 12): one row per group with all the groups (not only the first
 * 1.000 of the screen); a pivot stays a pivot, with the totals when they make sense.
 */
export function reportSheet(name: string, spec: ReportSpec, r: ReportResult): Sheet {
  const f = FORMAT[r.unit]
  if (spec.chart.type === 'pivot' && r.splits.length === 2) {
    const p = toPivot(r.rows, r.additive, 16_000)
    const headers = [`${r.splits[0].label} / ${r.splits[1].label}`, ...p.colLabels, ...(p.rowTotals ? ['Totale'] : [])]
    const rows = p.rowLabels.map((label, i) => [label, ...p.cells[i], ...(p.rowTotals ? [p.rowTotals[i]] : [])])
    if (p.colTotals) rows.push(['Totale', ...p.colTotals, p.total])
    return { name, headers, rows, formats: [null, ...headers.slice(1).map(() => f)], boldLastRow: !!p.colTotals }
  }
  if (r.splits.length === 0) {
    const rows: (string | number | null)[][] = [[r.measureLabel, r.rows[0]?.value ?? 0]]
    if (r.previous !== undefined && r.previous !== null) rows.push(['Periodo prima', r.previous])
    return { name, headers: ['', r.measureLabel], rows, formats: [null, f] }
  }
  return {
    name,
    headers: [...r.splits.map(s => s.label), r.measureLabel],
    rows: r.rows.map(row => [...row.labels, row.value]),
    formats: [...r.splits.map(() => null), f],
  }
}
