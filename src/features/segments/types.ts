export type FilterOp =
  | 'eq'
  | 'neq'
  | 'contains'
  | 'not_contains'
  | 'starts_with'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'between'
  | 'is_empty'
  | 'is_not_empty'
  | 'in'
  | 'has_tag'
  | 'not_has_tag'
  | 'in_segment'
  | 'linked_to_company'

export type FilterCondition = { field: string; op: FilterOp; value?: unknown }
export type FilterGroup = { match: 'all' | 'any'; conditions: (FilterCondition | FilterGroup)[] }
export type ObjectType = 'contact' | 'company'

export type FieldType = 'text' | 'number' | 'date' | 'select' | 'boolean' | 'tags' | 'segment' | 'company' | 'consent'

export type FieldSpec = { field: string; label: string; type: FieldType; ops: FilterOp[]; options?: string[]; optionLabels?: Record<string, string> }

export const OP_LABEL: Record<FilterOp, string> = {
  eq: 'è',
  neq: 'non è',
  contains: 'contiene',
  not_contains: 'non contiene',
  starts_with: 'inizia con',
  gt: 'è maggiore di',
  gte: 'è almeno',
  lt: 'è minore di',
  lte: 'è al massimo',
  between: 'è tra',
  is_empty: 'è vuoto',
  is_not_empty: 'non è vuoto',
  in: 'è uno di',
  has_tag: 'ha l’etichetta',
  not_has_tag: 'non ha l’etichetta',
  in_segment: 'è nel segmento',
  linked_to_company: 'lavora per',
}

export function isGroup(c: FilterCondition | FilterGroup): c is FilterGroup {
  return 'conditions' in c
}
