import { z } from 'zod'
import { can, type RoleGrant } from '@/features/members/permissions'
import type { FilterGroup } from '@/features/segments/types'
import { SOURCE_KEYS, sourceCatalog, type ReportField, type ReportModule, type SourceSpec, type Unit } from './catalog'

// The structured description of a report (design 2026-11-02 §7, design §5.13): the same one the AI of tappa 9
// will write. validateSpec refuses anything that is not in the catalogue before it reaches the database.

export const TIME_GRAINS = ['day', 'week', 'month', 'quarter', 'year'] as const
export type TimeGrain = (typeof TIME_GRAINS)[number]
export const GRAIN_LABEL: Record<TimeGrain, string> = { day: 'Giorno', week: 'Settimana', month: 'Mese', quarter: 'Trimestre', year: 'Anno' }

export const PERIOD_PRESETS = ['7g', '30g', '90g', '12m', 'anno', 'tutto'] as const
export type PeriodPreset = (typeof PERIOD_PRESETS)[number]
export const PERIOD_LABEL: Record<PeriodPreset, string> = {
  '7g': 'Ultimi 7 giorni',
  '30g': 'Ultimi 30 giorni',
  '90g': 'Ultimi 90 giorni',
  '12m': 'Ultimi 12 mesi',
  anno: 'Quest’anno',
  tutto: 'Sempre',
}

export const CHART_TYPES = ['bar', 'line', 'pie', 'number', 'table', 'pivot', 'map'] as const
export type ChartType = (typeof CHART_TYPES)[number]
export const CHART_LABEL: Record<ChartType, string> = {
  bar: 'Barre',
  line: 'Linee',
  pie: 'Torta',
  number: 'Numero',
  table: 'Tabella',
  pivot: 'Tabella pivot',
  map: 'Mappa',
}

export const MAX_SPLITS = 2
export const MAX_BANDS = 10
export const MAX_TOP = 50
export const MAX_ONLY = 20

const DATE = /^\d{4}-\d{2}-\d{2}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const splitSchema = z.object({
  field: z.string().min(1).max(80),
  grain: z.enum(TIME_GRAINS).optional(),
  /** Thresholds, growing; for money in euro. N thresholds make N+1 bands. */
  bands: z.array(z.number().finite()).min(1).max(MAX_BANDS).optional(),
})

const filterSchema = z.union([
  z.object({ group: z.custom<FilterGroup>(v => typeof v === 'object' && v !== null && 'conditions' in v) }),
  z.object({ segmentId: z.string().regex(UUID) }),
  z.object({ listId: z.string().regex(UUID) }),
])

export const reportSpecSchema = z.object({
  source: z.enum(SOURCE_KEYS),
  measure: z.union([
    z.object({ op: z.literal('count') }),
    z.object({ op: z.enum(['sum', 'avg', 'min', 'max']), field: z.string().min(1).max(80) }),
    z.object({ ready: z.string().min(1).max(40) }),
  ]),
  split: z.array(splitSchema).max(MAX_SPLITS),
  filter: filterSchema.optional(),
  /** Only the rows whose field has one of these values (e.g. one event, one campaign): the "Vedi i numeri" of tappa 12. */
  only: z.object({ field: z.string().min(1).max(80), values: z.array(z.string().max(200)).min(1).max(MAX_ONLY) }).optional(),
  /** Only the first N groups, the biggest first ("i 10 prodotti più venduti"). */
  top: z.number().int().min(1).max(MAX_TOP).optional(),
  period: z.union([z.object({ preset: z.enum(PERIOD_PRESETS) }), z.object({ from: z.string().regex(DATE), to: z.string().regex(DATE) })]).optional(),
  chart: z.object({
    type: z.enum(CHART_TYPES),
    stacked: z.boolean().optional(),
    horizontal: z.boolean().optional(),
    donut: z.boolean().optional(),
  }),
})

export type ReportSpec = z.infer<typeof reportSpecSchema>
export type Split = ReportSpec['split'][number]
export type Measure = ReportSpec['measure']

export type ValidCtx = {
  role?: RoleGrant
  /** The catalogue with the custom fields of the account. */
  catalog?: SourceSpec[]
  modules?: Partial<Record<ReportModule, boolean>>
}

export type Validated = { ok: true; spec: ReportSpec; source: SourceSpec } | { ok: false; error: string }

const fieldsOf = (s: SourceSpec) => new Map(s.fields.map(f => [f.key, f]))

/** True when the role (and the modules on) let it see the source. */
export function sourceVisible(s: SourceSpec, ctx: ValidCtx): boolean {
  if (s.module && ctx.modules) {
    const needed = Array.isArray(s.module) ? s.module : [s.module]
    if (needed.every(m => ctx.modules![m] === false)) return false
  }
  return !ctx.role || can(ctx.role, s.area, 'view')
}

export function fieldAllowed(f: ReportField, ctx: ValidCtx): boolean {
  return !f.area || !ctx.role || can(ctx.role, f.area, 'view')
}

/** The unit of the number a report gives back. */
export function unitOf(spec: ReportSpec, source: SourceSpec): Unit {
  const m = spec.measure
  if ('ready' in m) return source.ready.find(r => r.key === m.ready)?.unit ?? 'number'
  if (m.op === 'count') return 'count'
  return source.fields.find(f => f.key === m.field)?.type === 'money' ? 'euro' : 'number'
}

/** Checks a description against the catalogue, the role and the chart; the error is a sentence for the user. */
export function validateSpec(input: unknown, ctx: ValidCtx = {}): Validated {
  const parsed = reportSpecSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Il report non è scritto bene' }
  const spec = parsed.data
  const source = (ctx.catalog ?? sourceCatalog()).find(s => s.key === spec.source)
  if (!source) return { ok: false, error: 'Questi dati non si possono analizzare' }
  if (!sourceVisible(source, ctx)) return { ok: false, error: 'Il tuo ruolo non vede questi dati' }
  const fields = fieldsOf(source)

  const m = spec.measure
  if ('ready' in m) {
    const r = source.ready.find(x => x.key === m.ready)
    if (!r) return { ok: false, error: 'Questa misura non esiste per questi dati' }
    if (r.area && ctx.role && !can(ctx.role, r.area, 'view')) return { ok: false, error: 'Il tuo ruolo non vede questi dati' }
  } else if (m.op !== 'count') {
    const f = fields.get(m.field)
    if (!f) return { ok: false, error: 'Campo da misurare non valido' }
    if (!fieldAllowed(f, ctx)) return { ok: false, error: 'Il tuo ruolo non vede questi dati' }
    if ((f.type !== 'number' && f.type !== 'money') || f.splitOnly) return { ok: false, error: `“${f.label}” non è un numero: si può solo contare` }
  }

  for (const s of spec.split) {
    const f = fields.get(s.field)
    if (!f) return { ok: false, error: 'Divisione non valida' }
    if (!fieldAllowed(f, ctx)) return { ok: false, error: 'Il tuo ruolo non vede questi dati' }
    if (s.grain && f.type !== 'date') return { ok: false, error: `“${f.label}” non è una data` }
    if (f.type === 'date' && !s.grain) return { ok: false, error: `Scegli se dividere “${f.label}” per giorno, settimana, mese, trimestre o anno` }
    if (s.bands) {
      if (f.type !== 'number' && f.type !== 'money') return { ok: false, error: `Le fasce valgono solo per i numeri e gli importi` }
      if (s.bands.some((b, i) => i > 0 && b <= s.bands![i - 1])) return { ok: false, error: 'Le fasce devono crescere' }
    }
    if ((f.type === 'number' || f.type === 'money') && !s.bands) return { ok: false, error: `Per dividere per “${f.label}” scrivi le fasce` }
  }
  if (new Set(spec.split.map(s => s.field)).size !== spec.split.length) return { ok: false, error: 'Due divisioni uguali' }

  if (spec.only) {
    const f = fields.get(spec.only.field)
    if (!f || f.type === 'number' || f.type === 'money' || f.type === 'date') return { ok: false, error: 'Filtro sui valori non valido' }
    if (!fieldAllowed(f, ctx)) return { ok: false, error: 'Il tuo ruolo non vede questi dati' }
  }
  if (spec.top !== undefined) {
    if (spec.split.length !== 1 || spec.split[0].grain) return { ok: false, error: '“Solo i primi” vale con una sola divisione che non sia una data' }
    if (['line', 'map', 'number', 'pivot'].includes(spec.chart.type)) return { ok: false, error: '“Solo i primi” vale per barre, torta e tabella' }
  }

  const region = spec.split.find(s => s.field.endsWith('region'))
  switch (spec.chart.type) {
    case 'number':
      if (spec.split.length > 0) return { ok: false, error: 'Il numero singolo non si divide: scegli un altro grafico' }
      break
    case 'pivot':
      if (spec.split.length !== 2) return { ok: false, error: 'La tabella pivot ha bisogno di due divisioni' }
      break
    case 'map':
      if (!region || spec.split.length !== 1) return { ok: false, error: 'La mappa ha bisogno di una sola divisione per regione' }
      break
    case 'pie':
    case 'line':
    case 'bar':
      if (spec.split.length === 0) return { ok: false, error: 'Questo grafico ha bisogno di almeno una divisione' }
      if (spec.chart.type === 'pie' && spec.split.length !== 1) return { ok: false, error: 'La torta ha una sola divisione' }
      break
    case 'table':
      break
  }
  if (spec.period && 'from' in spec.period && spec.period.from > spec.period.to) return { ok: false, error: 'Il periodo finisce prima di cominciare' }
  return { ok: true, spec, source }
}

/** The chart that suits the data best (design §7.2): the user can always change it. */
export function suggestChart(spec: Pick<ReportSpec, 'split'>, source: SourceSpec): ChartType {
  const fields = fieldsOf(source)
  const types = spec.split.map(s => fields.get(s.field)?.type)
  if (spec.split.length === 0) return 'number'
  if (types[0] === 'date') return 'line'
  if (spec.split.length === 1 && spec.split[0].field.endsWith('region')) return 'map'
  if (spec.split.length === 2) return 'pivot'
  return 'bar'
}

/** Label of a band: "fino a 10.000 €", "10.000–50.000 €", "oltre 50.000 €". */
export function bandLabel(bands: number[], i: number, money: boolean): string {
  const f = (n: number) => n.toLocaleString('it-IT', { maximumFractionDigits: 2, useGrouping: true }) + (money ? ' €' : '')
  if (i === 0) return `meno di ${f(bands[0])}`
  if (i >= bands.length) return `${f(bands[bands.length - 1])} e oltre`
  return `${f(bands[i - 1]).replace(/ €$/, '')}–${f(bands[i])}`
}

/** A new report: counted month by month over the last 12 months, when the data has a date. */
export function defaultSpec(source: SourceSpec): ReportSpec {
  const date = source.fields.find(f => f.key === source.dateField)
  const split: Split[] = date ? [{ field: date.key, grain: 'month' }] : []
  return { source: source.key, measure: { op: 'count' }, split, period: { preset: '12m' }, chart: { type: suggestChart({ split }, source) } }
}

/** The period in words, for the image of a chart: "Ultimi 30 giorni", "Dal 2026-01-01 al 2026-03-31", "Sempre". */
export function periodText(period: ReportSpec['period']): string {
  if (!period) return PERIOD_LABEL.tutto
  if ('preset' in period) return PERIOD_LABEL[period.preset]
  const it = (d: string) => d.split('-').reverse().join('/')
  return `Dal ${it(period.from)} al ${it(period.to)}`
}
