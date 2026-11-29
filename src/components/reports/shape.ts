import type { Unit } from '@/features/reports/catalog'

// Pure helpers that turn the table of a report into what each chart draws (plan tappa 6, Task 7).

export type Row = { keys: (string | null)[]; labels: string[]; value: number }
export type ChartData = {
  unit: Unit
  measureLabel: string
  splits: { label: string; time?: string }[]
  rows: Row[]
  additive: boolean
  previous?: number | null
}

/** Categorical series in fixed order (globals.css): the 8th and later go into "Altro". */
export const MAX_SERIES = 7
export const OTHER = 'Altro'

const EURO = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' })
const EURO_CENTS = new Intl.NumberFormat('it-IT', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: 'always',
})

const INT = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0, useGrouping: 'always' })
const NUM = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2, useGrouping: 'always' })

/** A value as the user reads it: "12.400 €", "3,4%", "1.250". */
export function formatValue(n: number, unit: Unit, precise = false): string {
  switch (unit) {
    case 'euro':
      return (precise || Math.abs(n) < 100 ? EURO_CENTS : EURO).format(n)
    case 'percent':
      return `${n.toLocaleString('it-IT', { maximumFractionDigits: 1 })}%`
    case 'count':
      return INT.format(Math.round(n))
    default:
      return NUM.format(n)
  }
}

/** Short form for axes: "12k €", "1,2 mln". */
export function formatTick(n: number, unit: Unit): string {
  const abs = Math.abs(n)
  const short =
    abs >= 1_000_000
      ? `${(n / 1_000_000).toLocaleString('it-IT', { maximumFractionDigits: 1 })} mln`
      : abs >= 10_000
        ? `${Math.round(n / 1000)}k`
        : n.toLocaleString('it-IT', { maximumFractionDigits: 1 })
  return unit === 'euro' ? `${short} €` : unit === 'percent' ? `${short}%` : short
}

/** Round axis: 0 to a "nice" maximum, with 4 steps. */
export function niceScale(max: number, min = 0): { min: number; max: number; ticks: number[] } {
  const lo = Math.min(0, min)
  const hi = Math.max(0, max)
  if (hi === lo) return { min: 0, max: 1, ticks: [0, 1] }
  const raw = (hi - lo) / 4
  const pow = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map(m => m * pow).find(s => s >= raw)!
  const start = Math.floor(lo / step) * step
  const end = Math.ceil(hi / step) * step
  const ticks: number[] = []
  for (let t = start; t <= end + step / 2; t += step) ticks.push(Number(t.toFixed(10)))
  return { min: start, max: end, ticks }
}

/** One series (one division): labels and values in order. */
export function single(rows: Row[]): { label: string; value: number; keys: (string | null)[] }[] {
  return rows.map(r => ({ label: r.labels[0] ?? '', value: r.value, keys: r.keys }))
}

/** Slices of a pie: the 7 largest, the rest in "Altro" (only for figures that add up). */
export function slices(rows: Row[]): { label: string; value: number; keys: (string | null)[] | null }[] {
  const sorted = [...rows].filter(r => r.value > 0).sort((a, b) => b.value - a.value)
  const top = sorted.slice(0, MAX_SERIES).map(r => ({ label: r.labels[0], value: r.value, keys: r.keys as (string | null)[] | null }))
  const rest = sorted.slice(MAX_SERIES).reduce((s, r) => s + r.value, 0)
  return rest > 0 ? [...top, { label: OTHER, value: rest, keys: null }] : top
}

export type Series = { name: string; values: number[]; other: boolean }

/**
 * Two divisions as series: the categories are the first division (in their order), the series the second.
 * The series are the largest 7 by total; the rest add up in "Altro" when the figure adds up, otherwise are left out.
 */
export function toSeries(
  rows: Row[],
  additive: boolean,
): { categories: string[]; categoryKeys: (string | null)[]; series: Series[]; seriesKeys: (string | null)[]; dropped: number } {
  const categories: string[] = []
  const categoryKeys: (string | null)[] = []
  const catIndex = new Map<string, number>()
  const totals = new Map<string, { label: string; key: string | null; total: number }>()
  for (const r of rows) {
    const ck = String(r.keys[0])
    if (!catIndex.has(ck)) {
      catIndex.set(ck, categories.length)
      categories.push(r.labels[0])
      categoryKeys.push(r.keys[0])
    }
    const sk = String(r.keys[1])
    const t = totals.get(sk) ?? { label: r.labels[1] ?? '', key: r.keys[1] ?? null, total: 0 }
    t.total += Math.abs(r.value)
    totals.set(sk, t)
  }
  const ranked = [...totals.entries()].sort((a, b) => b[1].total - a[1].total)
  const kept = ranked.slice(0, MAX_SERIES)
  const rest = ranked.slice(MAX_SERIES)
  const keptIndex = new Map(kept.map(([k], i) => [k, i]))
  const series: Series[] = kept.map(([, t]) => ({ name: t.label, values: categories.map(() => 0), other: false }))
  const other: Series = { name: OTHER, values: categories.map(() => 0), other: true }
  for (const r of rows) {
    const ci = catIndex.get(String(r.keys[0]))!
    const si = keptIndex.get(String(r.keys[1]))
    if (si !== undefined) series[si].values[ci] += r.value
    else if (additive) other.values[ci] += r.value
  }
  if (additive && rest.length > 0) series.push(other)
  return { categories, categoryKeys, series, seriesKeys: kept.map(([, t]) => t.key), dropped: additive ? 0 : rest.length }
}

export type Pivot = {
  rowLabels: string[]
  colLabels: string[]
  cells: (number | null)[][]
  rowTotals: number[] | null
  colTotals: number[] | null
  total: number | null
}

/** Rows = first division, columns = second (at most 50), with totals when the figure adds up. */
export function toPivot(rows: Row[], additive: boolean, maxCols = 50): Pivot & { droppedCols: number } {
  const rowIdx = new Map<string, number>()
  const colIdx = new Map<string, number>()
  const rowLabels: string[] = []
  const colLabels: string[] = []
  for (const r of rows) {
    const rk = String(r.keys[0])
    if (!rowIdx.has(rk)) {
      rowIdx.set(rk, rowLabels.length)
      rowLabels.push(r.labels[0])
    }
    const ck = String(r.keys[1])
    if (!colIdx.has(ck)) {
      colIdx.set(ck, colLabels.length)
      colLabels.push(r.labels[1])
    }
  }
  const shownCols = Math.min(colLabels.length, maxCols)
  const cells: (number | null)[][] = rowLabels.map(() => Array.from({ length: shownCols }, () => null))
  for (const r of rows) {
    const c = colIdx.get(String(r.keys[1]))!
    if (c < shownCols) cells[rowIdx.get(String(r.keys[0]))!][c] = r.value
  }
  const sum = (xs: (number | null)[]) => xs.reduce<number>((s, x) => s + (x ?? 0), 0)
  return {
    rowLabels,
    colLabels: colLabels.slice(0, shownCols),
    cells,
    rowTotals: additive ? cells.map(sum) : null,
    colTotals: additive ? colLabels.slice(0, shownCols).map((_, c) => sum(cells.map(row => row[c]))) : null,
    total: additive ? sum(cells.map(sum)) : null,
    droppedCols: colLabels.length - shownCols,
  }
}

/** Five classes for the map, from the smallest to the largest value (0 = no data). */
export function mapClasses(values: number[]): { limits: number[]; classOf: (v: number | undefined) => number } {
  const max = Math.max(0, ...values)
  const limits = [1, 2, 3, 4, 5].map(i => (max * i) / 5)
  return { limits, classOf: v => (v === undefined || v <= 0 ? 0 : Math.min(5, Math.max(1, Math.ceil((v / (max || 1)) * 5)))) }
}

/** A sentence for screen readers (design §7.2): what it shows, the direction, the highest value. */
export function describe(data: ChartData, title: string): string {
  const fmt = (n: number) => formatValue(n, data.unit)
  if (data.splits.length === 0) {
    const v = data.rows[0]?.value ?? 0
    return `${title}: ${fmt(v)}.`
  }
  if (data.rows.length === 0) return `${title}: nessun dato nel periodo.`
  if (data.splits.length === 1) {
    const top = [...data.rows].sort((a, b) => b.value - a.value)[0]
    let trend = ''
    if (data.splits[0].time && data.rows.length >= 4) {
      const half = Math.floor(data.rows.length / 2)
      const a = data.rows.slice(0, half).reduce((s, r) => s + r.value, 0)
      const b = data.rows.slice(-half).reduce((s, r) => s + r.value, 0)
      trend = b > a * 1.1 ? ', in crescita' : b < a * 0.9 ? ', in calo' : ', stabile'
    }
    return `${title}, per ${data.splits[0].label.toLowerCase()}${trend}. Il valore più alto è ${top.labels[0]} con ${fmt(top.value)}.`
  }
  return `${title}, per ${data.splits[0].label.toLowerCase()} e ${data.splits[1].label.toLowerCase()}: ${data.rows.length} combinazioni. Usa “Mostra come tabella” per leggerle tutte.`
}
