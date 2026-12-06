import { STAGE_LABEL, STAGES, type Stage } from '@/features/stages/stages'
import type { FilterGroup, ObjectType } from './types'

// Punti di partenza pronti (plan tappa 10, Task 6): a few groups that every business asks for, with the numbers
// to change. Each one becomes a dynamic segment, so it stays right day after day. Pure: used by the page and the
// server actions with the same rules.

export type TemplateParam =
  | { key: string; kind: 'number'; label: string; min: number; max: number; suffix?: string }
  | { key: string; kind: 'stage'; label: string }
  | { key: string; kind: 'text'; label: string; placeholder?: string }
  | { key: string; kind: 'product'; label: string }

export type TemplateValues = Record<string, string | number>

export type SegmentTemplate = {
  key: string
  objectType: ObjectType
  title: string
  description: string
  params: TemplateParam[]
  defaults: TemplateValues
  /** The part of the CRM that must be on (and the role must see) for the template to make sense. */
  needs?: 'orders' | 'loyalty' | 'campaigns' | 'sales'
  name: (v: TemplateValues) => string
  definition: (v: TemplateValues) => FilterGroup
}

const all = (...conditions: FilterGroup['conditions']): FilterGroup => ({ match: 'all', conditions })
const num = (v: TemplateValues, k: string) => Number(v[k])
const stageOf = (v: TemplateValues): Stage => (STAGES as readonly string[]).includes(String(v.stage)) ? (v.stage as Stage) : 'lead'

export const SEGMENT_TEMPLATES: SegmentTemplate[] = [
  {
    key: 'lapsed',
    objectType: 'contact',
    title: 'Non comprano da un po’',
    description: 'Chi ha comprato almeno una volta ma non torna da tanti giorni: da richiamare con un’offerta.',
    params: [{ key: 'days', kind: 'number', label: 'Da quanti giorni', min: 7, max: 1000, suffix: 'giorni' }],
    defaults: { days: 90 },
    needs: 'orders',
    name: v => `Non comprano da ${num(v, 'days')} giorni`,
    definition: v => all({ field: 'orders.days_since_last', op: 'gte', value: num(v, 'days') }),
  },
  {
    key: 'big_spenders',
    objectType: 'contact',
    title: 'Hanno speso di più',
    description: 'I clienti che negli ultimi 12 mesi hanno speso più di una cifra.',
    params: [{ key: 'euro', kind: 'number', label: 'Più di', min: 1, max: 1_000_000, suffix: '€' }],
    defaults: { euro: 500 },
    needs: 'orders',
    name: v => `Hanno speso più di ${num(v, 'euro').toLocaleString('it-IT')} €`,
    definition: v => all({ field: 'orders.total_12m', op: 'gt', value: num(v, 'euro') }),
  },
  {
    key: 'loyalty_no_orders',
    objectType: 'contact',
    title: 'Iscritti alla fedeltà senza acquisti',
    description: 'Hanno la carta punti ma non hanno ancora comprato: un benvenuto li aiuta a iniziare.',
    params: [],
    defaults: {},
    needs: 'loyalty',
    name: () => 'Iscritti alla fedeltà senza acquisti',
    definition: () => all({ field: 'loyalty.enrolled', op: 'eq', value: true }, { field: 'orders.last_date', op: 'is_empty' }),
  },
  {
    key: 'opened_last',
    objectType: 'contact',
    title: 'Hanno aperto l’ultima campagna',
    description: 'Chi ha aperto l’ultima email mandata: le persone più interessate in questo momento.',
    params: [],
    defaults: {},
    needs: 'campaigns',
    name: () => 'Hanno aperto l’ultima campagna',
    definition: () => all({ field: 'email.opened_last_campaign', op: 'eq', value: true }),
  },
  {
    key: 'companies_province',
    objectType: 'company',
    title: 'Aziende di una provincia',
    description: 'Le aziende con la sede in una provincia, per una visita o un invito.',
    params: [{ key: 'province', kind: 'text', label: 'Provincia (sigla)', placeholder: 'MI' }],
    defaults: { province: '' },
    name: v => `Aziende della provincia di ${String(v.province).toUpperCase()}`,
    definition: v => all({ field: 'address.province', op: 'eq', value: String(v.province).trim() }),
  },
  {
    key: 'stage',
    objectType: 'contact',
    title: 'Nella stessa fase',
    description: 'Le persone in una fase del percorso, per esempio i lead da qualificare.',
    params: [{ key: 'stage', kind: 'stage', label: 'Fase' }],
    defaults: { stage: 'mql' },
    name: v => `Fase: ${STAGE_LABEL[stageOf(v)]}`,
    definition: v => all({ field: 'stage', op: 'eq', value: stageOf(v) }),
  },
  {
    key: 'sql_no_deal',
    objectType: 'contact',
    title: 'Pronti per una trattativa',
    description: 'Le persone in fase SQL che non hanno ancora una trattativa aperta.',
    params: [],
    defaults: {},
    needs: 'sales',
    name: () => 'SQL senza trattativa',
    definition: () => all({ field: 'stage', op: 'eq', value: 'sql' }, { field: 'deals.open', op: 'eq', value: 0 }),
  },
  {
    key: 'bought_product',
    objectType: 'contact',
    title: 'Hanno comprato un prodotto',
    description: 'Chi ha comprato un certo prodotto, per proporre quello che ci va insieme.',
    params: [{ key: 'product', kind: 'product', label: 'Prodotto' }],
    defaults: { product: '' },
    needs: 'orders',
    name: () => 'Hanno comprato il prodotto',
    definition: v => all({ field: 'orders.product', op: 'has_product', value: String(v.product) }),
  },
  {
    key: 'birthday',
    objectType: 'contact',
    title: 'Compleanno questo mese',
    description: 'Chi compie gli anni nel mese in corso: il segmento cambia da solo ogni mese.',
    params: [],
    defaults: {},
    name: () => 'Compleanno questo mese',
    definition: () => all({ field: 'birthday.this_month', op: 'eq', value: true }),
  },
  {
    key: 'new',
    objectType: 'contact',
    title: 'Nuovi',
    description: 'Le persone entrate nel CRM negli ultimi giorni, per un messaggio di benvenuto.',
    params: [{ key: 'days', kind: 'number', label: 'Negli ultimi', min: 1, max: 365, suffix: 'giorni' }],
    defaults: { days: 30 },
    name: v => `Nuovi negli ultimi ${num(v, 'days')} giorni`,
    definition: v => all({ field: 'created_days', op: 'lte', value: num(v, 'days') }),
  },
]

export const templateByKey = (key: string) => SEGMENT_TEMPLATES.find(t => t.key === key) ?? null

/** The values typed on the page, checked against the template: numbers in range, a known stage, a non empty text. */
export function cleanValues(t: SegmentTemplate, raw: TemplateValues): TemplateValues | null {
  const out: TemplateValues = {}
  for (const p of t.params) {
    const v = raw[p.key] ?? t.defaults[p.key]
    if (p.kind === 'number') {
      const n = Number(v)
      if (!Number.isFinite(n) || n < p.min || n > p.max) return null
      out[p.key] = Math.round(n)
    } else if (p.kind === 'stage') {
      if (!(STAGES as readonly string[]).includes(String(v))) return null
      out[p.key] = String(v)
    } else {
      const s = String(v ?? '').trim()
      if (!s || s.length > 80) return null
      out[p.key] = s
    }
  }
  return out
}
