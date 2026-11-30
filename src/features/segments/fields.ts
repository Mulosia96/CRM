import type { CustomFieldDef } from '@/features/custom-fields/validate'
import { LEVEL_LABEL, LEVEL_ORDER } from '@/features/loyalty/rules'
import { can, type RoleGrant } from '@/features/members/permissions'
import { STAGE_LABEL, STAGES } from '@/features/stages/stages'
import type { FieldSpec, FieldType, FilterOp, ObjectType } from './types'

const TEXT_OPS: FilterOp[] = ['eq', 'neq', 'contains', 'not_contains', 'starts_with', 'is_empty', 'is_not_empty']
const NUMBER_OPS: FilterOp[] = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'between', 'is_empty', 'is_not_empty']
const DATE_OPS: FilterOp[] = ['eq', 'gt', 'gte', 'lt', 'lte', 'between', 'is_empty', 'is_not_empty']
const SELECT_OPS: FilterOp[] = ['eq', 'neq', 'in', 'is_empty', 'is_not_empty']
const BOOLEAN_OPS: FilterOp[] = ['eq', 'is_empty', 'is_not_empty']

export const OPS_BY_TYPE: Record<FieldType, FilterOp[]> = {
  text: TEXT_OPS,
  number: NUMBER_OPS,
  date: DATE_OPS,
  select: SELECT_OPS,
  boolean: BOOLEAN_OPS,
  tags: ['has_tag', 'not_has_tag'],
  segment: ['in_segment'],
  company: ['linked_to_company'],
  consent: ['eq'],
}

const SOURCES = ['manual', 'import', 'site', 'form', 'event', 'ai']
const CONSENT_VALUES = ['granted', 'revoked', 'unknown']

function spec(field: string, label: string, type: FieldType, options?: string[]): FieldSpec {
  return { field, label, type, ops: OPS_BY_TYPE[type], ...(options ? { options } : {}) }
}

/** Fase del lead (tappa 10, Task 3). */
const STAGE_FIELD: FieldSpec = { ...spec('stage', 'Fase', 'select', [...STAGES]), ops: ['eq', 'neq', 'in'], optionLabels: STAGE_LABEL }

const COUNT_OPS = NUMBER_OPS.filter(o => o !== 'is_empty' && o !== 'is_not_empty')

/** What people did: completed orders (last 12 months from now) and the points card. */
export const BEHAVIOUR_FIELDS: FieldSpec[] = [
  spec('orders.last_date', 'Data dell’ultimo ordine', 'date'),
  { ...spec('orders.count_12m', 'Ordini negli ultimi 12 mesi', 'number'), ops: COUNT_OPS },
  { ...spec('orders.total_12m', 'Speso negli ultimi 12 mesi (€)', 'number'), ops: COUNT_OPS },
  { ...spec('loyalty.enrolled', 'Iscritto alla raccolta punti', 'boolean'), ops: ['eq'] },
  { ...spec('loyalty.points', 'Punti', 'number'), ops: COUNT_OPS },
  { ...spec('loyalty.level', 'Livello fedeltà', 'select', [...LEVEL_ORDER]), optionLabels: LEVEL_LABEL },
]

/**
 * Fields a filter may use. Anything not in this list is rejected by compileFilter.
 * Behaviour fields (orders, points) exist for people; later stages add campaigns.
 */
/** True when the role may see the data behind a field (orders and points are parts of their own). */
export function fieldVisible(field: string, role?: RoleGrant): boolean {
  if (!role) return true
  if (field.startsWith('orders.')) return can(role, 'orders', 'view')
  if (field.startsWith('loyalty.')) return can(role, 'loyalty_desk', 'view')
  return true
}

/** Without a role the catalogue is complete (sites, tests); with a role, fields of hidden parts are left out. */
export function fieldCatalog(objectType: ObjectType, defs: CustomFieldDef[], role?: RoleGrant): FieldSpec[] {
  const base =
    objectType === 'contact'
      ? [
          spec('first_name', 'Nome', 'text'),
          spec('last_name', 'Cognome', 'text'),
          spec('email', 'Email', 'text'),
          spec('phone', 'Telefono', 'text'),
          spec('birth_date', 'Data di nascita', 'date'),
          spec('address.city', 'Città', 'text'),
          spec('address.province', 'Provincia', 'text'),
          spec('source', 'Origine', 'select', SOURCES),
          STAGE_FIELD,
          spec('created_at', 'Creato il', 'date'),
          spec('tags', 'Etichette', 'tags'),
          spec('segment', 'Segmento', 'segment'),
          spec('company', 'Azienda', 'company'),
          spec('consent.email_marketing', 'Consenso email promozionali', 'consent', CONSENT_VALUES),
          spec('consent.loyalty_profiling', 'Consenso profilazione fedeltà', 'consent', CONSENT_VALUES),
          ...BEHAVIOUR_FIELDS,
        ]
      : [
          spec('name', 'Ragione sociale', 'text'),
          spec('vat_number', 'Partita IVA', 'text'),
          spec('email', 'Email', 'text'),
          spec('phone', 'Telefono', 'text'),
          spec('industry', 'Settore', 'text'),
          spec('annual_revenue', 'Fatturato annuo (€)', 'number'),
          STAGE_FIELD,
          spec('address.city', 'Città', 'text'),
          spec('address.province', 'Provincia', 'text'),
          spec('created_at', 'Creata il', 'date'),
          spec('tags', 'Etichette', 'tags'),
          spec('segment', 'Segmento', 'segment'),
        ]
  return [...base, ...defs.map(d => spec(`custom.${d.key}`, d.label, d.type, d.type === 'select' ? d.options : undefined))].filter(f =>
    fieldVisible(f.field, role),
  )
}
