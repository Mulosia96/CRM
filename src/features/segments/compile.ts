import { sql, type SQL } from 'drizzle-orm'
import {
  campaigns,
  companies,
  consents,
  contactCompanies,
  contacts,
  deals,
  emailMessages,
  entityTags,
  loyaltyCards,
  loyaltyLedger,
  orderLines,
  orders,
  salesStages,
  segmentMembers,
  tasks,
} from '@/db/schema'
import type { CustomFieldDef } from '@/features/custom-fields/validate'
import { DEFAULT_PROGRAM, LEVEL_ORDER, type LoyaltyProgram } from '@/features/loyalty/rules'
import { parseItalianDate } from '@/lib/normalize'
import { escapeLike } from '@/lib/sql-helpers'
import type { RoleGrant } from '@/features/members/permissions'
import { fieldCatalog, fieldVisible } from './fields'
import { isGroup, type FieldSpec, type FilterCondition, type FilterGroup, type ObjectType } from './types'

export class FilterError extends Error {}

/** The filter is fine, but uses data the current role cannot see (it works for the owner). */
export class HiddenFieldError extends FilterError {}

export type SegmentLookup = Map<string, { objectType: ObjectType; kind: 'dynamic' | 'static'; definition: FilterGroup | null }>

export type CompileCtx = {
  objectType: ObjectType
  accountId: string
  defs: CustomFieldDef[]
  /** Segments of the account, needed only for "in_segment" conditions. */
  segments?: SegmentLookup
  /** Level thresholds for "loyalty.level" (the defaults when missing). */
  loyalty?: LoyaltyProgram
  /** When given, fields of parts the role cannot see are refused (design 2026-11-02 §4.3). */
  role?: RoleGrant
}

const MAX_DEPTH = 3
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Table = typeof contacts | typeof companies

/** Completed orders of the person; with `recent`, only those of the last 12 months. */
function completedOrders(ctx: CompileCtx, recent: boolean): SQL {
  const base = sql`${orders.accountId} = ${ctx.accountId} and ${orders.contactId} = ${contacts.id} and ${orders.status} = 'completed'`
  return recent ? sql`${base} and ${orders.orderedAt} >= now() - interval '12 months'` : base
}

/** Behaviour of a person (orders, points card), computed per row with the indexes on orders and ledger. */
function behaviourOf(field: string, ctx: CompileCtx): SQL | null {
  const card = sql`exists (select 1 from ${loyaltyCards} where ${loyaltyCards.accountId} = ${ctx.accountId} and ${loyaltyCards.contactId} = ${contacts.id})`
  switch (field) {
    case 'orders.last_date':
      return sql`(select (max(${orders.orderedAt}) at time zone 'Europe/Rome')::date from ${orders} where ${completedOrders(ctx, false)})`
    case 'orders.count_12m':
      return sql`(select count(*) from ${orders} where ${completedOrders(ctx, true)})`
    case 'orders.total_12m':
      return sql`(select coalesce(sum(${orders.paidCents}), 0) / 100.0 from ${orders} where ${completedOrders(ctx, true)})`
    case 'orders.days_since_last':
      return sql`((now() at time zone 'Europe/Rome')::date - (select (max(${orders.orderedAt}) at time zone 'Europe/Rome')::date from ${orders} where ${completedOrders(ctx, false)}))`
    case 'birthday.this_month':
      return sql`coalesce(extract(month from ${contacts.birthDate}) = extract(month from now() at time zone 'Europe/Rome'), false)`
    case 'email.opened_last_campaign': {
      // The last campaign sent by the business: did this person open it?
      const last = sql`(select ${campaigns.id} from ${campaigns} where ${campaigns.accountId} = ${ctx.accountId} and ${campaigns.sentAt} is not null order by ${campaigns.sentAt} desc limit 1)`
      return sql`exists (select 1 from ${emailMessages} where ${emailMessages.accountId} = ${ctx.accountId} and ${emailMessages.contactId} = ${contacts.id} and ${emailMessages.campaignId} = ${last} and ${emailMessages.openedAt} is not null)`
    }
    case 'loyalty.enrolled':
      return card
    case 'loyalty.points':
      return sql`(select coalesce(sum(${loyaltyLedger.delta}), 0) from ${loyaltyLedger} where ${loyaltyLedger.accountId} = ${ctx.accountId} and ${loyaltyLedger.contactId} = ${contacts.id})`
    case 'loyalty.level': {
      // Same rule as levelFor: the highest level reached by orders OR spending; no card, no level.
      const p = ctx.loyalty ?? DEFAULT_PROGRAM
      const levels = (LEVEL_ORDER.slice(1) as (keyof LoyaltyProgram['levels'])[]).reverse()
      const whens = levels.map(
        k => sql`when count(*) >= ${p.levels[k].minOrders} or coalesce(sum(${orders.paidCents}), 0) >= ${p.levels[k].minSpentCents} then ${k}`,
      )
      return sql`case when ${card} then (select case ${sql.join(whens, sql` `)} else 'nuovo' end from ${orders} where ${completedOrders(ctx, true)}) end`
    }
  }
  return null
}

/** SQL expression for a catalog field. Field names map to columns here and are never spliced into SQL. */
function columnOf(table: Table, objectType: ObjectType, spec: FieldSpec, ctx: CompileCtx): SQL {
  const f = spec.field
  if (objectType === 'contact') {
    const behaviour = behaviourOf(f, ctx)
    if (behaviour) return behaviour
  }
  if (f.startsWith('custom.')) {
    const text = sql`(${table.custom} ->> ${f.slice('custom.'.length)})`
    if (spec.type === 'number') return sql`${text}::numeric`
    if (spec.type === 'date') return sql`${text}::date`
    if (spec.type === 'boolean') return sql`${text}::boolean`
    return text
  }
  if (f === 'address.city') return sql`(${table.address} ->> 'city')`
  if (f === 'address.province') return sql`(${table.address} ->> 'province')`
  if (f === 'created_at') return sql`(${table.createdAt} at time zone 'Europe/Rome')::date`
  if (f === 'created_days') return sql`((now() at time zone 'Europe/Rome')::date - (${table.createdAt} at time zone 'Europe/Rome')::date)`
  if (f === 'deals.open') {
    const link = objectType === 'contact' ? sql`${deals.contactId} = ${table.id}` : sql`${deals.companyId} = ${table.id}`
    return sql`(select count(*) from ${deals} join ${salesStages} on ${salesStages.id} = ${deals.stageId} where ${deals.accountId} = ${ctx.accountId} and ${link} and ${salesStages.kind} = 'open')`
  }
  if (f === 'seo.score' && objectType === 'company')
    return sql`(select s.last_score from seo_sites s where s.account_id = ${ctx.accountId} and s.company_id = ${table.id} and s.last_score is not null
      order by s.last_scanned_at desc limit 1)`
  if (f === 'tasks.open') {
    const link = objectType === 'contact' ? sql`${tasks.contactId} = ${table.id}` : sql`${tasks.companyId} = ${table.id}`
    return sql`(select count(*) from ${tasks} where ${tasks.accountId} = ${ctx.accountId} and ${link} and ${tasks.status} <> 'done')`
  }
  const columns: Record<string, SQL> =
    objectType === 'contact'
      ? {
          first_name: sql`${contacts.firstName}`,
          last_name: sql`${contacts.lastName}`,
          email: sql`${contacts.email}`,
          phone: sql`${contacts.phone}`,
          birth_date: sql`${contacts.birthDate}`,
          source: sql`${contacts.source}`,
          stage: sql`${contacts.stage}`,
        }
      : {
          name: sql`${companies.name}`,
          vat_number: sql`${companies.vatNumber}`,
          email: sql`${companies.email}`,
          phone: sql`${companies.phone}`,
          industry: sql`${companies.industry}`,
          annual_revenue: sql`(${companies.annualRevenueCents} / 100.0)`,
          stage: sql`${companies.stage}`,
        }
  const col = columns[f]
  if (!col) throw new FilterError(`Campo non filtrabile: ${f}`)
  return col
}

function textValue(v: unknown): string {
  if (typeof v !== 'string' && typeof v !== 'number') throw new FilterError('Scrivi un valore')
  const s = String(v).trim()
  if (!s) throw new FilterError('Scrivi un valore')
  return s
}

function numberValue(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string') {
    const s = v.trim()
    const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s)
    if (s && Number.isFinite(n)) return n
  }
  throw new FilterError('Scrivi un numero')
}

function dateValue(v: unknown): string {
  const d = typeof v === 'string' ? parseItalianDate(v) : null
  if (!d) throw new FilterError('Scrivi una data (gg/mm/aaaa)')
  return d
}

function uuidValue(v: unknown): string {
  if (typeof v !== 'string' || !UUID.test(v)) throw new FilterError('Valore non valido')
  return v
}

function compileCondition(c: FilterCondition, ctx: CompileCtx, table: Table, catalog: Map<string, FieldSpec>, visited: Set<string>): SQL {
  const spec = catalog.get(c.field)
  if (!spec) throw new FilterError(`Campo non filtrabile: ${c.field}`)
  if (!fieldVisible(c.field, ctx.role)) throw new HiddenFieldError('Questo filtro usa dati che il tuo ruolo non vede')
  if (!spec.ops.includes(c.op)) throw new FilterError(`Operatore non ammesso per ${spec.label}`)

  switch (spec.type) {
    case 'tags': {
      const tagId = uuidValue(c.value)
      const has = sql`exists (select 1 from ${entityTags} where ${entityTags.accountId} = ${ctx.accountId} and ${entityTags.entityType} = ${ctx.objectType} and ${entityTags.entityId} = ${table.id} and ${entityTags.tagId} = ${tagId})`
      return c.op === 'has_tag' ? has : sql`not ${has}`
    }
    case 'company': {
      const companyId = uuidValue(c.value)
      return sql`exists (select 1 from ${contactCompanies} where ${contactCompanies.accountId} = ${ctx.accountId} and ${contactCompanies.contactId} = ${table.id} and ${contactCompanies.companyId} = ${companyId})`
    }
    case 'consent': {
      const purpose = spec.field.slice('consent.'.length)
      const value = textValue(c.value)
      if (!(spec.options ?? []).includes(value)) throw new FilterError(`Valore non previsto per ${spec.label}`)
      // Latest row per person and purpose decides; no row means "unknown".
      const latest = sql`(select ${consents.status} from ${consents} where ${consents.accountId} = ${ctx.accountId} and ${consents.contactId} = ${table.id} and ${consents.purpose} = ${purpose} order by ${consents.recordedAt} desc limit 1)`
      return sql`coalesce(${latest}, 'unknown') = ${value}`
    }
    case 'product': {
      // Bought in a completed order, at any time (tappa 10, Task 7).
      const productId = uuidValue(c.value)
      const bought = sql`exists (select 1 from ${orderLines} join ${orders} on ${orders.id} = ${orderLines.orderId} where ${orderLines.accountId} = ${ctx.accountId} and ${orderLines.productId} = ${productId} and ${orders.contactId} = ${table.id} and ${orders.status} = 'completed')`
      return c.op === 'has_product' ? bought : sql`not ${bought}`
    }
    case 'segment': {
      const segmentId = uuidValue(c.value)
      const seg = ctx.segments?.get(segmentId)
      if (!seg || seg.objectType !== ctx.objectType) return sql`false`
      if (seg.kind === 'static') {
        return sql`${table.id} in (select ${segmentMembers.entityId} from ${segmentMembers} where ${segmentMembers.accountId} = ${ctx.accountId} and ${segmentMembers.segmentId} = ${segmentId})`
      }
      if (visited.has(segmentId)) throw new FilterError('Un segmento non può contenere sé stesso')
      return compileGroup(seg.definition ?? { match: 'all', conditions: [] }, ctx, table, catalog, 1, new Set([...visited, segmentId]))
    }
  }

  const col = columnOf(table, ctx.objectType, spec, ctx)
  if (c.op === 'is_empty') return spec.type === 'text' || spec.type === 'select' ? sql`(${col} is null or ${col} = '')` : sql`${col} is null`
  if (c.op === 'is_not_empty') return spec.type === 'text' || spec.type === 'select' ? sql`(${col} is not null and ${col} <> '')` : sql`${col} is not null`

  switch (spec.type) {
    case 'text': {
      const v = textValue(c.value)
      switch (c.op) {
        case 'eq':
          return sql`lower(${col}) = lower(${v})`
        case 'neq':
          return sql`(${col} is null or lower(${col}) <> lower(${v}))`
        case 'contains':
          return sql`${col} ilike ${'%' + escapeLike(v) + '%'}`
        case 'not_contains':
          return sql`(${col} is null or ${col} not ilike ${'%' + escapeLike(v) + '%'})`
        case 'starts_with':
          return sql`${col} ilike ${escapeLike(v) + '%'}`
      }
      break
    }
    case 'select': {
      const allowed = spec.options ?? []
      const check = (s: string) => {
        if (!allowed.includes(s)) throw new FilterError(`Valore non previsto per ${spec.label}`)
        return s
      }
      if (c.op === 'in') {
        if (!Array.isArray(c.value) || c.value.length === 0) throw new FilterError('Scegli almeno un valore')
        const values = c.value.map(v => check(textValue(v)))
        return sql`${col} in (${sql.join(
          values.map(v => sql`${v}`),
          sql`, `,
        )})`
      }
      const v = check(textValue(c.value))
      return c.op === 'eq' ? sql`${col} = ${v}` : sql`(${col} is null or ${col} <> ${v})`
    }
    case 'boolean': {
      if (typeof c.value !== 'boolean') throw new FilterError('Scegli sì o no')
      return sql`${col} = ${c.value}`
    }
    case 'number':
    case 'date': {
      const value = spec.type === 'number' ? numberValue : (v: unknown) => dateValue(v)
      const param = (v: unknown) => (spec.type === 'number' ? sql`${value(v)}` : sql`${value(v)}::date`)
      if (c.op === 'between') {
        if (!Array.isArray(c.value) || c.value.length !== 2) throw new FilterError('Servono due valori')
        return sql`${col} between ${param(c.value[0])} and ${param(c.value[1])}`
      }
      const p = param(c.value)
      switch (c.op) {
        case 'eq':
          return sql`${col} = ${p}`
        case 'neq':
          return sql`(${col} is null or ${col} <> ${p})`
        case 'gt':
          return sql`${col} > ${p}`
        case 'gte':
          return sql`${col} >= ${p}`
        case 'lt':
          return sql`${col} < ${p}`
        case 'lte':
          return sql`${col} <= ${p}`
      }
    }
  }
  throw new FilterError(`Operatore non ammesso per ${spec.label}`)
}

function compileGroup(group: FilterGroup, ctx: CompileCtx, table: Table, catalog: Map<string, FieldSpec>, depth: number, visited: Set<string>): SQL {
  if (depth > MAX_DEPTH) throw new FilterError('Troppi gruppi uno dentro l’altro (massimo 3)')
  if (group.match !== 'all' && group.match !== 'any') throw new FilterError('Gruppo non valido')
  if (!Array.isArray(group.conditions)) throw new FilterError('Gruppo non valido')
  if (group.conditions.length === 0) return sql`true`
  const parts = group.conditions.map(c =>
    isGroup(c) ? compileGroup(c, ctx, table, catalog, depth + 1, visited) : compileCondition(c, ctx, table, catalog, visited),
  )
  return sql`(${sql.join(parts, group.match === 'all' ? sql` and ` : sql` or `)})`
}

/** Turns a saved filter into a parameterized WHERE fragment for the contacts or companies table. */
export function compileFilter(def: FilterGroup, ctx: CompileCtx): SQL {
  const table = ctx.objectType === 'contact' ? contacts : companies
  const catalog = new Map(fieldCatalog(ctx.objectType, ctx.defs).map(s => [s.field, s]))
  return compileGroup(def, ctx, table, catalog, 1, new Set())
}
