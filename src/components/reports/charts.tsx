'use client'

import { useEffect, useRef, useState } from 'react'
import type { Unit } from '@/features/reports/catalog'
import italy from './italy-regions.json'
import { formatTick, formatValue, mapClasses, niceScale, single, slices, toPivot, toSeries, type ChartData, type Series } from './shape'

// The charts of the reports (design 2026-11-02 §7.2), drawn in SVG at the real width of their box so the text keeps
// its size on a phone. Colours are tokens of globals.css: 7 series in fixed order, "Altro" neutral, one hue for the map.

export const SERIES_FILL = ['fill-series-1', 'fill-series-2', 'fill-series-3', 'fill-series-4', 'fill-series-5', 'fill-series-6', 'fill-series-7']
export const SERIES_STROKE = [
  'stroke-series-1',
  'stroke-series-2',
  'stroke-series-3',
  'stroke-series-4',
  'stroke-series-5',
  'stroke-series-6',
  'stroke-series-7',
]
export const SERIES_BG = ['bg-series-1', 'bg-series-2', 'bg-series-3', 'bg-series-4', 'bg-series-5', 'bg-series-6', 'bg-series-7']
const SEQ_FILL = ['fill-muted', 'fill-seq-1', 'fill-seq-2', 'fill-seq-3', 'fill-seq-4', 'fill-seq-5']
const SEQ_BG = ['bg-muted', 'bg-seq-1', 'bg-seq-2', 'bg-seq-3', 'bg-seq-4', 'bg-seq-5']

const fillOf = (s: Series, i: number) => (s.other ? 'fill-series-other' : SERIES_FILL[i % 7])
const strokeOf = (s: Series, i: number) => (s.other ? 'stroke-series-other' : SERIES_STROKE[i % 7])
const bgOf = (s: Series, i: number) => (s.other ? 'bg-series-other' : SERIES_BG[i % 7])

export type Select = (keys: (string | null)[]) => void
type Hover = { title: string; value: string } | null

function useWidth<T extends HTMLElement>(fallback = 600) {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(fallback)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(entries => setWidth(Math.max(240, Math.floor(entries[0].contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return { ref, width }
}

/** What the pointer is on: a line above the chart, read out by screen readers too. */
function Readout({ hover, hint }: { hover: Hover; hint: string }) {
  return (
    <p aria-live="polite" className="min-h-5 text-sm text-muted-foreground">
      {hover ? (
        <>
          <span className="text-foreground">{hover.title}</span>: <span className="font-medium text-foreground tabular-nums">{hover.value}</span>
        </>
      ) : (
        hint
      )}
    </p>
  )
}

export function Legend({ series }: { series: Series[] }) {
  if (series.length < 2) return null
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Legenda">
      {series.map((s, i) => (
        <li key={s.name + i} className="flex items-center gap-1.5">
          <span aria-hidden className={`inline-block size-2.5 rounded-sm ${bgOf(s, i)}`} />
          {s.name}
        </li>
      ))}
    </ul>
  )
}

const HINT = 'Passa sopra al grafico per leggere i valori.'
const PAD = { top: 8, right: 12, bottom: 28, left: 56 }

function YAxis({ ticks, y, width, unit }: { ticks: number[]; y: (v: number) => number; width: number; unit: Unit }) {
  return (
    <g aria-hidden>
      {ticks.map(t => (
        <g key={t}>
          <line
            x1={PAD.left}
            x2={width - PAD.right}
            y1={y(t)}
            y2={y(t)}
            className={t === 0 ? 'stroke-border' : 'stroke-border/60'}
            strokeDasharray={t === 0 ? undefined : '2 4'}
          />
          <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px]">
            {formatTick(t, unit)}
          </text>
        </g>
      ))}
    </g>
  )
}

/** Labels under the bars or points: only as many as fit. */
function XLabels({ labels, x, height, width }: { labels: string[]; x: (i: number) => number; height: number; width: number }) {
  const room = (width - PAD.left - PAD.right) / Math.max(1, labels.length)
  const every = Math.max(1, Math.ceil(70 / room))
  return (
    <g aria-hidden>
      {labels.map((l, i) =>
        i % every === 0 || i === labels.length - 1 ? (
          <text key={i} x={x(i)} y={height - 8} textAnchor="middle" className="fill-muted-foreground text-[11px]">
            {l.length > 14 ? l.slice(0, 13) + '…' : l}
          </text>
        ) : null,
      )}
    </g>
  )
}

/** Vertical bars (one division) or grouped / stacked bars (two). */
export function Bars({ data, stacked, onSelect, height = 260 }: { data: ChartData; stacked?: boolean; onSelect?: Select; height?: number }) {
  const { ref, width } = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<Hover>(null)
  const two = data.splits.length === 2
  const s = two ? toSeries(data.rows, data.additive) : null
  const categories = s ? s.categories : data.rows.map(r => r.labels[0])
  const series: Series[] = s ? s.series : [{ name: data.measureLabel, values: data.rows.map(r => r.value), other: false }]
  const tops = categories.map((_, c) => (stacked ? series.reduce((a, x) => a + Math.max(0, x.values[c]), 0) : Math.max(0, ...series.map(x => x.values[c]))))
  const lows = categories.map((_, c) => Math.min(0, ...series.map(x => x.values[c])))
  const scale = niceScale(Math.max(0, ...tops), Math.min(0, ...lows))
  const plotH = height - PAD.top - PAD.bottom
  const y = (v: number) => PAD.top + plotH - ((v - scale.min) / (scale.max - scale.min)) * plotH
  const band = (width - PAD.left - PAD.right) / Math.max(1, categories.length)
  const groupW = Math.min(band * 0.72, stacked || !two ? 48 : 18 * series.length)
  const barW = stacked || !two ? groupW : Math.max(2, (groupW - 2 * (series.length - 1)) / series.length)
  const cx = (i: number) => PAD.left + band * i + band / 2
  const fmt = (v: number) => formatValue(v, data.unit)

  return (
    <div className="space-y-2">
      <Readout hover={hover} hint={HINT} />
      <div ref={ref}>
        <svg width={width} height={height} aria-hidden className="block">
          <YAxis ticks={scale.ticks} y={y} width={width} unit={data.unit} />
          {categories.map((cat, c) => {
            let acc = 0
            return series.map((sr, i) => {
              const v = sr.values[c]
              if (v === 0 && two) return null
              const x0 = stacked || !two ? cx(c) - groupW / 2 : cx(c) - groupW / 2 + i * (barW + 2)
              const from = stacked ? acc : 0
              const to = stacked ? acc + v : v
              if (stacked) acc += v
              const top = y(Math.max(from, to))
              const h = Math.max(v === 0 ? 0 : 1, Math.abs(y(from) - y(to)) - (stacked ? 2 : 0))
              const keys = s ? [s.categoryKeys[c], sr.other ? null : (s.seriesKeys[i] ?? null)] : data.rows[c].keys
              return (
                <rect
                  key={`${c}-${i}`}
                  x={x0}
                  y={top}
                  width={barW}
                  height={h}
                  rx={Math.min(4, barW / 2)}
                  className={`${fillOf(sr, i)} ${onSelect && !sr.other ? 'cursor-pointer' : ''} transition-opacity hover:opacity-80`}
                  onMouseEnter={() => setHover({ title: two ? `${cat} · ${sr.name}` : cat, value: fmt(v) })}
                  onMouseLeave={() => setHover(null)}
                  onClick={() => onSelect && !sr.other && onSelect(keys)}
                />
              )
            })
          })}
          <XLabels labels={categories} x={cx} height={height} width={width} />
        </svg>
      </div>
      <Legend series={series} />
    </div>
  )
}

/** Horizontal bars: many items with long names (products, cities). */
export function HBars({ data, onSelect }: { data: ChartData; onSelect?: Select }) {
  const { ref, width } = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<Hover>(null)
  const items = single(data.rows).slice(0, 50)
  const labelW = Math.min(180, Math.round(width * 0.35))
  const rowH = 26
  const scale = niceScale(Math.max(0, ...items.map(i => i.value)), Math.min(0, ...items.map(i => i.value)))
  const plotW = width - labelW - 72
  const x = (v: number) => labelW + ((v - scale.min) / (scale.max - scale.min)) * plotW
  return (
    <div className="space-y-2">
      <Readout hover={hover} hint={HINT} />
      <div ref={ref}>
        <svg width={width} height={items.length * rowH + 4} aria-hidden className="block">
          {items.map((it, i) => {
            const x0 = x(Math.min(0, it.value))
            const w = Math.max(it.value === 0 ? 0 : 2, Math.abs(x(it.value) - x(0)))
            return (
              <g
                key={i}
                className={onSelect ? 'cursor-pointer' : ''}
                onMouseEnter={() => setHover({ title: it.label, value: formatValue(it.value, data.unit) })}
                onMouseLeave={() => setHover(null)}
                onClick={() => onSelect?.(it.keys)}
              >
                <text x={labelW - 8} y={i * rowH + rowH / 2} dy="0.32em" textAnchor="end" className="fill-foreground text-[12px]">
                  {it.label.length > 24 ? it.label.slice(0, 23) + '…' : it.label}
                </text>
                <rect x={x0} y={i * rowH + 5} width={w} height={rowH - 10} rx="4" className="fill-series-1 hover:opacity-80" />
                <text x={x0 + w + 6} y={i * rowH + rowH / 2} dy="0.32em" className="fill-muted-foreground text-[11px] tabular-nums">
                  {formatValue(it.value, data.unit)}
                </text>
              </g>
            )
          })}
        </svg>
      </div>
    </div>
  )
}

/** Lines: one line, or one per series of the second division. */
export function Lines({ data, onSelect, height = 260 }: { data: ChartData; onSelect?: Select; height?: number }) {
  const { ref, width } = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<Hover>(null)
  const [at, setAt] = useState<number | null>(null)
  const two = data.splits.length === 2
  const s = two ? toSeries(data.rows, data.additive) : null
  const categories = s ? s.categories : data.rows.map(r => r.labels[0])
  const series: Series[] = s ? s.series : [{ name: data.measureLabel, values: data.rows.map(r => r.value), other: false }]
  const all = series.flatMap(x => x.values)
  const scale = niceScale(Math.max(0, ...all), Math.min(0, ...all))
  const plotH = height - PAD.top - PAD.bottom
  const y = (v: number) => PAD.top + plotH - ((v - scale.min) / (scale.max - scale.min)) * plotH
  const step = (width - PAD.left - PAD.right) / Math.max(1, categories.length - 1)
  const x = (i: number) => (categories.length === 1 ? (PAD.left + width - PAD.right) / 2 : PAD.left + i * step)

  function move(e: React.MouseEvent<SVGRectElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    const i = Math.max(0, Math.min(categories.length - 1, Math.round((e.clientX - box.left - (PAD.left - 0)) / (step || 1))))
    setAt(i)
    setHover({
      title: categories[i],
      value: series.map(sr => (two ? `${sr.name} ${formatValue(sr.values[i], data.unit)}` : formatValue(sr.values[i], data.unit))).join(' · '),
    })
  }

  return (
    <div className="space-y-2">
      <Readout hover={hover} hint={HINT} />
      <div ref={ref}>
        <svg width={width} height={height} aria-hidden className="block">
          <YAxis ticks={scale.ticks} y={y} width={width} unit={data.unit} />
          {at !== null && <line x1={x(at)} x2={x(at)} y1={PAD.top} y2={height - PAD.bottom} className="stroke-muted-foreground/50" />}
          {series.map((sr, i) => (
            <g key={sr.name + i}>
              <path
                d={sr.values.map((v, c) => `${c === 0 ? 'M' : 'L'}${x(c)},${y(v)}`).join(' ')}
                fill="none"
                strokeWidth={2}
                strokeLinejoin="round"
                className={strokeOf(sr, i)}
              />
              {(categories.length <= 24 || at !== null) &&
                sr.values.map((v, c) =>
                  categories.length <= 24 || c === at ? (
                    <circle key={c} cx={x(c)} cy={y(v)} r={c === at || categories.length <= 2 ? 5 : 3.5} strokeWidth={2} className={`${fillOf(sr, i)} stroke-card`} />
                  ) : null,
                )}
            </g>
          ))}
          <XLabels labels={categories} x={x} height={height} width={width} />
          <rect
            x={PAD.left - step / 2}
            y={0}
            width={width - PAD.left - PAD.right + step}
            height={height - PAD.bottom}
            fill="transparent"
            className={onSelect && !two ? 'cursor-pointer' : ''}
            onMouseMove={move}
            onMouseLeave={() => {
              setAt(null)
              setHover(null)
            }}
            onClick={() => onSelect && !two && at !== null && onSelect(data.rows[at].keys)}
          />
        </svg>
      </div>
      <Legend series={series} />
    </div>
  )
}

/** Pie or doughnut: at most 7 slices and "Altro", with a gap between slices. */
export function Pie({ data, donut, onSelect, height }: { data: ChartData; donut?: boolean; onSelect?: Select; height?: number }) {
  const [hover, setHover] = useState<Hover>(null)
  const parts = slices(data.rows)
  const total = parts.reduce((a, p) => a + p.value, 0)
  const R = 100
  const r = donut ? 58 : 0
  let angle = -Math.PI / 2
  const pct = (v: number) => `${((v / (total || 1)) * 100).toLocaleString('it-IT', { maximumFractionDigits: 1 })}%`
  const series: Series[] = parts.map(p => ({ name: p.label, values: [p.value], other: p.keys === null }))
  return (
    <div className="space-y-2">
      <Readout hover={hover} hint={HINT} />
      <div className="flex flex-wrap items-center gap-6">
        <svg
          viewBox="-104 -104 208 208"
          className="size-52 shrink-0"
          style={height ? { width: Math.min(208, height), height: Math.min(208, height) } : undefined}
          aria-hidden
        >
          {parts.length === 1 ? (
            <>
              <circle r={R} className={fillOf(series[0], 0)} />
              {r > 0 && <circle r={r} className="fill-card" />}
            </>
          ) : (
            parts.map((p, i) => {
              const a0 = angle
              const a1 = angle + (p.value / (total || 1)) * Math.PI * 2
              angle = a1
              const large = a1 - a0 > Math.PI ? 1 : 0
              const pt = (rad: number, a: number) => `${rad * Math.cos(a)},${rad * Math.sin(a)}`
              const d = r
                ? `M${pt(R, a0)} A${R},${R} 0 ${large} 1 ${pt(R, a1)} L${pt(r, a1)} A${r},${r} 0 ${large} 0 ${pt(r, a0)} Z`
                : `M0,0 L${pt(R, a0)} A${R},${R} 0 ${large} 1 ${pt(R, a1)} Z`
              return (
                <path
                  key={i}
                  d={d}
                  strokeWidth={2}
                  className={`${fillOf(series[i], i)} stroke-card ${onSelect && p.keys ? 'cursor-pointer' : ''} hover:opacity-80`}
                  onMouseEnter={() => setHover({ title: p.label, value: `${formatValue(p.value, data.unit)} (${pct(p.value)})` })}
                  onMouseLeave={() => setHover(null)}
                  onClick={() => onSelect && p.keys && onSelect(p.keys)}
                />
              )
            })
          )}
        </svg>
        <ul className="min-w-0 flex-1 space-y-1 text-sm">
          {parts.map((p, i) => (
            <li key={i} className="flex items-center gap-2">
              <span aria-hidden className={`inline-block size-2.5 shrink-0 rounded-sm ${bgOf(series[i], i)}`} />
              <span className="min-w-0 flex-1 truncate">{p.label}</span>
              <span className="tabular-nums text-muted-foreground">{pct(p.value)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

/** The single number, with the change against the period before (design §7.2). */
export function BigNumber({ data }: { data: ChartData }) {
  const v = data.rows[0]?.value ?? 0
  const prev = data.previous
  const change = prev === null || prev === undefined ? null : prev === 0 ? (v === 0 ? 0 : null) : ((v - prev) / Math.abs(prev)) * 100
  return (
    <div className="space-y-1">
      <p className="text-4xl font-semibold tracking-tight tabular-nums">{formatValue(v, data.unit)}</p>
      {prev !== undefined && prev !== null && (
        <p className="text-sm text-muted-foreground">
          {change === null ? (
            'Prima era 0'
          ) : (
            <>
              <span className={change > 0 ? 'text-success' : change < 0 ? 'text-destructive' : ''}>
                {change > 0 ? '▲' : change < 0 ? '▼' : '='} {Math.abs(change).toLocaleString('it-IT', { maximumFractionDigits: 1 })}%
              </span>{' '}
              rispetto al periodo prima ({formatValue(prev, data.unit)})
            </>
          )}
        </p>
      )}
    </div>
  )
}

/** The data as a table: always there, for every chart ("Mostra come tabella"). */
export function TableView({ data, onSelect }: { data: ChartData; onSelect?: Select }) {
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null)
  const rows = [...data.rows]
  if (sort)
    rows.sort(
      (a, b) => (sort.col === data.splits.length ? a.value - b.value : (a.labels[sort.col] ?? '').localeCompare(b.labels[sort.col] ?? '', 'it')) * sort.dir,
    )
  const head = [...data.splits.map(s => s.label), data.measureLabel]
  const total = data.additive && data.splits.length > 0 ? data.rows.reduce((a, r) => a + r.value, 0) : null
  return (
    <div className="max-h-96 overflow-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-muted text-left">
          <tr>
            {head.map((h, i) => (
              <th
                key={i}
                scope="col"
                aria-sort={sort?.col === i ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}
                className={`px-3 py-2 font-medium ${i === data.splits.length ? 'text-right' : ''}`}
              >
                <button type="button" className="hover:underline" onClick={() => setSort(s => ({ col: i, dir: s?.col === i && s.dir === 1 ? -1 : 1 }))}>
                  {h}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t">
              {r.labels.map((l, j) => (
                <td key={j} className="px-3 py-1.5">
                  {j === 0 && onSelect ? (
                    <button type="button" className="text-left hover:underline" onClick={() => onSelect(r.keys)}>
                      {l}
                    </button>
                  ) : (
                    l
                  )}
                </td>
              ))}
              <td className="px-3 py-1.5 text-right tabular-nums">{formatValue(r.value, data.unit, true)}</td>
            </tr>
          ))}
        </tbody>
        {total !== null && (
          <tfoot className="border-t bg-muted/50 font-medium">
            <tr>
              <th scope="row" colSpan={data.splits.length} className="px-3 py-1.5 text-left">
                Totale
              </th>
              <td className="px-3 py-1.5 text-right tabular-nums">{formatValue(total, data.unit, true)}</td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  )
}

/** Pivot table: first division in the rows, second in the columns, totals when they make sense. */
export function PivotView({ data }: { data: ChartData }) {
  const p = toPivot(data.rows, data.additive)
  const f = (v: number | null) => (v === null ? '–' : formatValue(v, data.unit))
  return (
    <div className="space-y-1">
      <div className="max-h-[28rem] overflow-auto rounded-lg border">
        <table className="text-sm">
          <thead className="sticky top-0 bg-muted">
            <tr>
              <th scope="col" className="sticky left-0 bg-muted px-3 py-2 text-left font-medium">
                {data.splits[0]?.label} \ {data.splits[1]?.label}
              </th>
              {p.colLabels.map((c, i) => (
                <th key={i} scope="col" className="px-3 py-2 text-right font-medium whitespace-nowrap">
                  {c}
                </th>
              ))}
              {p.rowTotals && (
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Totale
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {p.rowLabels.map((r, i) => (
              <tr key={i} className="border-t">
                <th scope="row" className="sticky left-0 bg-card px-3 py-1.5 text-left font-normal whitespace-nowrap">
                  {r}
                </th>
                {p.cells[i].map((v, j) => (
                  <td key={j} className="px-3 py-1.5 text-right tabular-nums">
                    {f(v)}
                  </td>
                ))}
                {p.rowTotals && <td className="px-3 py-1.5 text-right font-medium tabular-nums">{f(p.rowTotals[i])}</td>}
              </tr>
            ))}
          </tbody>
          {p.colTotals && (
            <tfoot className="border-t bg-muted/50 font-medium">
              <tr>
                <th scope="row" className="sticky left-0 bg-muted px-3 py-1.5 text-left">
                  Totale
                </th>
                {p.colTotals.map((v, j) => (
                  <td key={j} className="px-3 py-1.5 text-right tabular-nums">
                    {f(v)}
                  </td>
                ))}
                <td className="px-3 py-1.5 text-right tabular-nums">{f(p.total)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {p.droppedCols > 0 && (
        <p className="text-xs text-muted-foreground">Mostrate 50 colonne su {p.colLabels.length + p.droppedCols}: l’export in Excel le ha tutte.</p>
      )}
    </div>
  )
}

/** Italy by region, one hue from light (little) to dark (a lot); grey where there is nothing. */
export function ItalyMap({ data, onSelect, height }: { data: ChartData; onSelect?: Select; height?: number }) {
  const [hover, setHover] = useState<Hover>(null)
  const byRegion = new Map(data.rows.filter(r => r.keys[0] !== null).map(r => [r.keys[0] as string, r]))
  const { limits, classOf } = mapClasses(data.rows.filter(r => r.keys[0] !== null).map(r => r.value))
  const none = data.rows.find(r => r.keys[0] === null)
  const regions = italy.regions as Record<string, string>
  return (
    <div className="space-y-2">
      <Readout hover={hover} hint={HINT} />
      <div className="flex flex-wrap items-end gap-6">
        <svg viewBox={italy.viewBox} className="h-80 w-auto max-w-full" style={height ? { height: Math.min(320, height) } : undefined} aria-hidden>
          {Object.entries(regions).map(([name, d]) => {
            const r = byRegion.get(name)
            return (
              <path
                key={name}
                d={d}
                strokeWidth={1}
                className={`${SEQ_FILL[classOf(r?.value)]} stroke-card ${onSelect && r ? 'cursor-pointer' : ''} hover:opacity-80`}
                onMouseEnter={() => setHover({ title: name, value: r ? formatValue(r.value, data.unit) : 'nessun dato' })}
                onMouseLeave={() => setHover(null)}
                onClick={() => onSelect && r && onSelect(r.keys)}
              />
            )
          })}
        </svg>
        <div className="space-y-2 text-xs text-muted-foreground">
          <ul className="space-y-1" aria-label="Legenda">
            {limits[4] > 0 && limits.map((l, i) => (
              <li key={i} className="flex items-center gap-2">
                <span aria-hidden className={`inline-block size-3 rounded-sm ${SEQ_BG[i + 1]}`} />
                fino a {formatValue(l, data.unit)}
              </li>
            ))}
            <li className="flex items-center gap-2">
              <span aria-hidden className="inline-block size-3 rounded-sm bg-muted" />
              nessun dato
            </li>
          </ul>
          {none && <p>Senza regione: {formatValue(none.value, data.unit)}</p>}
          <p>Mappa: @svg-maps/italy, CC BY 4.0</p>
        </div>
      </div>
    </div>
  )
}
