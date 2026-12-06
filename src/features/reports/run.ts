import 'server-only'
import { sql, type SQL } from 'drizzle-orm'
import type { Tx } from '@/db/client'
import type { Modules } from '@/db/schema'
import { listCustomFields } from '@/features/custom-fields/service'
import { getProgram } from '@/features/loyalty/program'
import type { RoleGrant } from '@/features/members/permissions'
import { filterWhere, segmentWhere } from '@/features/segments/service'
import { FilterError, HiddenFieldError } from '@/features/segments/compile'
import { provinceName } from '@/lib/italy'
import { sourceCatalog, type SourceSpec, type Unit } from './catalog'
import { compileExists, compilePeople, compileReport } from './compile'
import type { SourceKey } from './catalog'
import { bandLabel, GRAIN_LABEL, unitOf, validateSpec, type ReportSpec, type Split, type TimeGrain } from './spec'

export type ReportRow = { keys: (string | null)[]; labels: string[]; value: number }

export type ReportResult = {
  unit: Unit
  /** The label of the measure ("Totale venduto", "Persone"). */
  measureLabel: string
  splits: { label: string; time?: TimeGrain }[]
  rows: ReportRow[]
  /** More groups than shown (the export has them all). */
  truncated: boolean
  /** Totals make sense (counts and sums; not averages, rates, minimums). */
  additive: boolean
  /** The single number: the same figure in the period before (null without a period). */
  previous?: number | null
}

export type RunOpts = {
  role: RoleGrant
  modules?: Modules
  now?: Date
  period?: ReportSpec['period']
  /** Rows to read: 1.000 on screen, up to 100.000 for the export. */
  limit?: number
}

export class ReportError extends Error {}

/** The catalogue of the account: the sources with its custom fields. */
export async function accountCatalog(tx: Tx, accountId: string): Promise<SourceSpec[]> {
  const [contact, company] = await Promise.all([listCustomFields(tx, accountId, 'contact'), listCustomFields(tx, accountId, 'company')])
  return sourceCatalog({ contact, company })
}

const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic']
const MONTHS_LONG = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']

/** "2026-10-01" as the user reads it for each grain. */
export function timeLabel(iso: string, grain: TimeGrain): string {
  const [y, m, d] = iso.split('-').map(Number)
  switch (grain) {
    case 'day':
      return `${d} ${MONTHS[m - 1]} ${y}`
    case 'week':
      return `sett. dal ${d} ${MONTHS[m - 1]} ${y}`
    case 'month':
      return `${MONTHS_LONG[m - 1]} ${y}`
    case 'quarter':
      return `${Math.floor((m - 1) / 3) + 1}° trim. ${y}`
    case 'year':
      return String(y)
  }
}

/** The next start of a period: "2026-10-01" + 1 month = "2026-11-01". */
export function nextKey(iso: string, grain: TimeGrain): string {
  const d = new Date(iso + 'T00:00:00Z')
  if (grain === 'day') d.setUTCDate(d.getUTCDate() + 1)
  else if (grain === 'week') d.setUTCDate(d.getUTCDate() + 7)
  else if (grain === 'month') d.setUTCMonth(d.getUTCMonth() + 1)
  else if (grain === 'quarter') d.setUTCMonth(d.getUTCMonth() + 3)
  else d.setUTCFullYear(d.getUTCFullYear() + 1)
  return d.toISOString().slice(0, 10)
}

/** A period without data is a 0, not a hole in the line (only for one division by time, at most 400 points). */
export function fillTime(rows: { keys: (string | null)[]; value: number }[], grain: TimeGrain): { keys: (string | null)[]; value: number }[] {
  const known = rows.filter(r => r.keys[0] !== null)
  if (known.length < 2) return rows
  const byKey = new Map(known.map(r => [r.keys[0] as string, r]))
  const out: { keys: (string | null)[]; value: number }[] = []
  let k = known[0].keys[0] as string
  const last = known[known.length - 1].keys[0] as string
  while (k <= last && out.length < 400) {
    out.push(byKey.get(k) ?? { keys: [k], value: 0 })
    k = nextKey(k, grain)
  }
  return [...out, ...rows.filter(r => r.keys[0] === null)]
}

function labelOf(key: string | null, split: Split, source: SourceSpec): string {
  const field = source.fields.find(f => f.key === split.field)!
  if (key === null) {
    if (field.key.endsWith('province')) return 'Senza provincia'
    if (field.key.endsWith('region')) return 'Senza regione'
    if (field.key === 'tag') return 'Senza etichetta'
    return 'Non indicato'
  }
  if (split.grain) return timeLabel(key, split.grain)
  if (split.bands) return bandLabel(split.bands, Number(key), field.type === 'money')
  if (field.key.endsWith('province')) return provinceName(key)
  if (field.type === 'bool') return key === 'true' ? 'Sì' : 'No'
  return field.options?.[key] ?? key
}

function measureLabel(spec: ReportSpec, source: SourceSpec): string {
  const m = spec.measure
  if ('ready' in m) return source.ready.find(r => r.key === m.ready)?.label ?? ''
  if (m.op === 'count') return source.countLabel
  const f = source.fields.find(x => x.key === m.field)?.label ?? ''
  return { sum: `${f}: somma`, avg: `${f}: media`, min: `${f}: minimo`, max: `${f}: massimo` }[m.op]
}

/** Checks the report against the catalogue and the role, and builds what every query of it needs. */
async function prepare(tx: Tx, accountId: string, input: unknown, o: RunOpts) {
  const catalog = await accountCatalog(tx, accountId)
  const checked = validateSpec(input, { role: o.role, catalog, modules: o.modules })
  if (!checked.ok) throw new ReportError(checked.error)
  const { spec, source } = checked

  let entityFilter: SQL | undefined
  let listId: string | undefined
  try {
    if (spec.filter && 'group' in spec.filter) entityFilter = await filterWhere(tx, accountId, source.entity, spec.filter.group, o.role)
    if (spec.filter && 'segmentId' in spec.filter) entityFilter = await segmentWhere(tx, accountId, spec.filter.segmentId, o.role)
  } catch (e) {
    if (e instanceof HiddenFieldError) throw new ReportError('Il filtro usa dati che il tuo ruolo non vede')
    if (e instanceof FilterError) throw new ReportError(e.message)
    throw e
  }
  if (spec.filter && 'listId' in spec.filter) {
    if (source.entity !== 'contact') throw new ReportError('Una lista contiene persone, non aziende')
    listId = spec.filter.listId
  }

  const customTypes = Object.fromEntries(source.fields.filter(f => f.key.startsWith('custom.')).map(f => [f.key.slice('custom.'.length), f.type]))
  const base = {
    accountId,
    now: o.now ?? new Date(),
    loyalty: source.key === 'contacts' ? await getProgram(tx, accountId) : undefined,
    modules: o.modules,
    entityFilter,
    listId,
    period: o.period ?? spec.period,
  }
  return { spec, source, base, customTypes }
}

/** A query with a 10 seconds limit: over it, a sentence the user can act on. */
async function timed<T>(tx: Tx, q: SQL): Promise<T[]> {
  await tx.execute(sql`set local statement_timeout = '10s'`)
  try {
    const rows = (await tx.execute(q)) as unknown as T[]
    await tx.execute(sql`set local statement_timeout = 0`)
    return rows
  } catch (e) {
    // After an error the transaction is over: nothing else runs in it.
    const code = (e as { cause?: { code?: string }; code?: string }).cause?.code ?? (e as { code?: string }).code
    if (code === '57014') throw new ReportError('Questo report è troppo pesante: restringi il periodo o i filtri')
    throw e
  }
}

/**
 * The people (or companies) behind a bar, a slice or a cell of the report: their ids, at most `limit`.
 * The same rights as the report: what the role cannot see stays out.
 */
export async function reportEntities(
  tx: Tx,
  accountId: string,
  input: unknown,
  keys: (string | null)[],
  o: RunOpts,
): Promise<{ entity: 'contact' | 'company'; ids: string[] }> {
  const { spec, source, base, customTypes } = await prepare(tx, accountId, input, o)
  const rows = await timed<{ id: string }>(tx, compilePeople(spec, { ...base, limit: Math.min(o.limit ?? 200, 100_000) }, keys, customTypes))
  return { entity: source.entity, ids: rows.map(r => r.id) }
}

/**
 * Runs a report with the rights of the user (withUserDb + the role): refused when the role does not see its data.
 * A query over 10 seconds stops with a sentence the user can act on.
 */
export async function runReport(tx: Tx, accountId: string, input: unknown, o: RunOpts): Promise<ReportResult> {
  const { spec, source, base, customTypes } = await prepare(tx, accountId, input, o)
  const limit = Math.min(o.limit ?? 1000, 100_000)
  const run = (q: SQL) => timed<{ k0?: string | null; k1?: string | null; v: number | null }>(tx, q)
  const raw = await run(compileReport(spec, { ...base, limit: limit + 1 }, customTypes))
  const truncated = raw.length > limit
  let rows = raw.slice(0, limit).map(r => ({
    keys: spec.split.map((_, i) => (i === 0 ? (r.k0 ?? null) : (r.k1 ?? null))),
    value: Number(r.v ?? 0),
  }))
  const time = spec.split[0]?.grain
  if (time && spec.split.length === 1) rows = fillTime(rows, time)

  let previous: number | null | undefined
  if (spec.chart.type === 'number' && spec.split.length === 0) {
    const period = base.period
    if (period && !('preset' in period && period.preset === 'tutto')) {
      const [p] = await run(compileReport(spec, { ...base, previous: true, limit: 1 }, customTypes))
      previous = Number(p?.v ?? 0)
    } else previous = null
  }

  return {
    unit: unitOf(spec, source),
    additive: 'ready' in spec.measure ? unitOf(spec, source) === 'count' : spec.measure.op === 'count' || spec.measure.op === 'sum',
    measureLabel: measureLabel(spec, source),
    splits: spec.split.map(s => ({ label: source.fields.find(f => f.key === s.field)!.label, ...(s.grain ? { time: s.grain } : {}) })),
    rows: rows.map(r => ({ ...r, labels: r.keys.map((k, i) => labelOf(k, spec.split[i], source)) })),
    truncated,
    ...(previous !== undefined ? { previous } : {}),
  }
}

export { GRAIN_LABEL }

/** The sources (of those given) with at least one row the user can see. */
export async function sourcesWithData(tx: Tx, accountId: string, keys: SourceKey[], modules?: Modules): Promise<Set<SourceKey>> {
  const found = new Set<SourceKey>()
  for (const key of new Set(keys)) {
    const [r] = await timed<{ yes: boolean }>(tx, compileExists(key, { accountId, now: new Date(), modules }))
    if (r?.yes) found.add(key)
  }
  return found
}
