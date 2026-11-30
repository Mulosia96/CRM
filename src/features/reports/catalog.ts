import type { CustomFieldDef } from '@/features/custom-fields/validate'
import { STAGE_LABEL } from '@/features/stages/stages'
import { LEVEL_LABEL } from '@/features/loyalty/rules'
import type { Area } from '@/features/members/permissions'
import { SOURCE_LABEL } from '@/lib/format'

// What a report can analyse (design 2026-11-02 §7.1): the sources, and for each the fields it can be divided by
// or measured on. Anything not here is refused by validateSpec; the SQL of each field is in compile.ts.

export const SOURCE_KEYS = [
  'contacts',
  'companies',
  'orders',
  'order_lines',
  'loyalty',
  'emails',
  'automations',
  'lists',
  'deals',
  'quotes',
  'quote_lines',
] as const
export type SourceKey = (typeof SOURCE_KEYS)[number]

export type ReportFieldType = 'text' | 'select' | 'bool' | 'date' | 'number' | 'money'
export type Unit = 'count' | 'number' | 'euro' | 'percent'

export type ReportField = {
  key: string
  label: string
  type: ReportFieldType
  /** Labels of the values of a select (the value itself is shown when missing). */
  options?: Record<string, string>
  /** A part of the CRM the role must see, besides the one of the source (e.g. spending of a person: orders). */
  area?: Area
  /** Only for dividing, not for measuring (e.g. a tag: a person with two tags is in two groups). */
  splitOnly?: boolean
}

export type ReadyMeasure = { key: string; label: string; unit: Unit; area?: Area }

export type SourceSpec = {
  key: SourceKey
  label: string
  /** One example, shown under the source in the builder. */
  example: string
  /** The part of the CRM the role must see. */
  area: Area
  /** The module that must be on, if any. */
  module?: 'orders' | 'loyalty' | 'campaigns' | 'sales'
  /** What "how many" counts. */
  countLabel: string
  /** The people (or companies) the filters, segments and lists apply to. */
  entity: 'contact' | 'company'
  /** The date the period and the comparison use. */
  dateField: string
  fields: ReportField[]
  ready: ReadyMeasure[]
}

const CONTACT_SOURCES: Record<string, string> = SOURCE_LABEL
const CONSENT: Record<string, string> = { granted: 'Sì', revoked: 'Ritirato', unknown: 'Non chiesto' }
const ORDER_CHANNEL: Record<string, string> = { banco: 'Banco', sito: 'Sito', telefono: 'Telefono', altro: 'Altro' }
const LEDGER_KIND: Record<string, string> = {
  earn: 'Punti dagli ordini',
  welcome: 'Benvenuto',
  birthday: 'Compleanno',
  redeem: 'Premi riscattati',
  refund: 'Storni',
  adjust: 'Correzioni',
}
const EMAIL_KIND: Record<string, string> = { campaign: 'Campagna', automation: 'Automazione' }
const EMAIL_STATUS: Record<string, string> = {
  queued: 'In coda',
  sending: 'In invio',
  sent: 'Inviata',
  delivered: 'Consegnata',
  bounced: 'Rimbalzata',
  complained: 'Segnalata come spam',
  skipped: 'Non partita',
  failed: 'Non riuscita',
  interrupted: 'Interrotta',
}
const ENROLL_STATUS: Record<string, string> = { active: 'Dentro', done: 'Alla fine', exited: 'Uscita' }
const SUB_SOURCE: Record<string, string> = {
  manual: 'A mano',
  import: 'Import',
  form: 'Modulo del sito',
  segment: 'Da un segmento',
  automation: 'Da un’automazione',
}
const SUB_STATUS: Record<string, string> = { pending: 'Da confermare', subscribed: 'Iscritta', unsubscribed: 'Disiscritta' }
const DEAL_OUTCOME: Record<string, string> = { open: 'Aperta', won: 'Vinta', lost: 'Persa' }
const QUOTE_STATUS: Record<string, string> = {
  draft: 'Bozza',
  sent: 'Inviato',
  accepted: 'Accettato',
  rejected: 'Rifiutato',
  expired: 'Scaduto',
  cancelled: 'Annullato',
  replaced: 'Sostituito',
}

/** Where the person lives and where they come from: the same for every source about people. */
const personFields = (prefix: string): ReportField[] => [
  { key: `${prefix}city`, label: 'Città', type: 'text' },
  { key: `${prefix}province`, label: 'Provincia', type: 'select' },
  { key: `${prefix}region`, label: 'Regione', type: 'select' },
  { key: `${prefix}source`, label: 'Origine della persona', type: 'select', options: CONTACT_SOURCES },
  { key: `${prefix}stage`, label: 'Fase della persona', type: 'select', options: STAGE_LABEL },
]

const customFields = (defs: CustomFieldDef[]): ReportField[] =>
  defs.map(d => ({
    key: `custom.${d.key}`,
    label: d.label,
    type: d.type === 'number' ? 'number' : d.type === 'date' ? 'date' : d.type === 'boolean' ? 'bool' : d.type === 'select' ? 'select' : 'text',
  }))

/** The sources and their fields; custom fields come from the account. */
export function sourceCatalog(defs: { contact: CustomFieldDef[]; company: CustomFieldDef[] } = { contact: [], company: [] }): SourceSpec[] {
  return [
    {
      key: 'contacts',
      label: 'Persone',
      example: 'Quanti clienti nuovi ogni mese, da dove arrivano, in quale provincia vivono.',
      area: 'contacts',
      countLabel: 'Persone',
      entity: 'contact',
      dateField: 'created_at',
      fields: [
        { key: 'created_at', label: 'Data di creazione', type: 'date' },
        ...personFields(''),
        { key: 'tag', label: 'Etichetta', type: 'select', splitOnly: true },
        { key: 'consent_email', label: 'Consenso email promozionali', type: 'select', options: CONSENT },
        { key: 'loyalty_level', label: 'Livello fedeltà', type: 'select', options: { ...LEVEL_LABEL, none: 'Senza tessera' }, area: 'loyalty_desk' },
        { key: 'spent', label: 'Speso in tutto', type: 'money', area: 'orders' },
        { key: 'order_count', label: 'Ordini in tutto', type: 'number', area: 'orders' },
        ...customFields(defs.contact),
      ],
      ready: [],
    },
    {
      key: 'companies',
      label: 'Aziende',
      example: 'Clienti per fascia di fatturato e regione, aziende per settore.',
      area: 'contacts',
      countLabel: 'Aziende',
      entity: 'company',
      dateField: 'created_at',
      fields: [
        { key: 'created_at', label: 'Data di creazione', type: 'date' },
        { key: 'industry', label: 'Settore', type: 'text' },
        { key: 'stage', label: 'Fase', type: 'select', options: STAGE_LABEL },
        { key: 'city', label: 'Città', type: 'text' },
        { key: 'province', label: 'Provincia', type: 'select' },
        { key: 'region', label: 'Regione', type: 'select' },
        { key: 'tag', label: 'Etichetta', type: 'select', splitOnly: true },
        { key: 'annual_revenue', label: 'Fatturato annuo', type: 'money' },
        { key: 'people', label: 'Persone collegate', type: 'number' },
        { key: 'spent', label: 'Speso in tutto', type: 'money', area: 'orders' },
        ...customFields(defs.company),
      ],
      ready: [],
    },
    {
      key: 'orders',
      label: 'Ordini',
      example: 'Quanto hai venduto ogni mese, per canale, per provincia dei clienti.',
      area: 'orders',
      module: 'orders',
      countLabel: 'Ordini',
      entity: 'contact',
      dateField: 'ordered_at',
      fields: [
        { key: 'ordered_at', label: 'Data dell’ordine', type: 'date' },
        { key: 'channel', label: 'Canale', type: 'select', options: ORDER_CHANNEL },
        { key: 'total', label: 'Totale', type: 'money' },
        { key: 'paid', label: 'Pagato', type: 'money' },
        { key: 'points', label: 'Punti', type: 'number' },
        ...personFields('person.'),
      ],
      ready: [
        { key: 'customers', label: 'Clienti diversi', unit: 'count' },
        { key: 'avg_per_customer', label: 'Spesa media per cliente', unit: 'euro' },
        { key: 'orders_per_customer', label: 'Ordini per cliente', unit: 'number' },
      ],
    },
    {
      key: 'order_lines',
      label: 'Prodotti venduti',
      example: 'I prodotti più venduti, per quantità o per incasso.',
      area: 'orders',
      module: 'orders',
      countLabel: 'Righe',
      entity: 'contact',
      dateField: 'ordered_at',
      fields: [
        { key: 'product', label: 'Prodotto', type: 'text' },
        { key: 'ordered_at', label: 'Data dell’ordine', type: 'date' },
        { key: 'channel', label: 'Canale', type: 'select', options: ORDER_CHANNEL },
        { key: 'is_reward', label: 'Dato come premio', type: 'bool' },
        { key: 'quantity', label: 'Quantità', type: 'number' },
        { key: 'line_total', label: 'Incasso', type: 'money' },
        { key: 'unit_price', label: 'Prezzo', type: 'money' },
      ],
      ready: [],
    },
    {
      key: 'loyalty',
      label: 'Punti fedeltà',
      example: 'Punti dati e riscattati ogni mese, premi più richiesti.',
      area: 'loyalty_desk',
      module: 'loyalty',
      countLabel: 'Movimenti',
      entity: 'contact',
      dateField: 'created_at',
      fields: [
        { key: 'created_at', label: 'Data', type: 'date' },
        { key: 'kind', label: 'Tipo di movimento', type: 'select', options: LEDGER_KIND },
        { key: 'reward', label: 'Premio', type: 'text' },
        { key: 'delta', label: 'Punti', type: 'number' },
        ...personFields('person.'),
      ],
      ready: [
        { key: 'points_given', label: 'Punti dati', unit: 'number' },
        { key: 'points_used', label: 'Punti riscattati', unit: 'number' },
        { key: 'members', label: 'Persone diverse', unit: 'count' },
      ],
    },
    {
      key: 'emails',
      label: 'Email e campagne',
      example: 'Email inviate ogni settimana, aperture e clic per campagna.',
      area: 'campaigns',
      module: 'campaigns',
      countLabel: 'Email',
      entity: 'contact',
      dateField: 'sent_at',
      fields: [
        { key: 'sent_at', label: 'Data di invio', type: 'date' },
        { key: 'from', label: 'Campagna o automazione', type: 'text' },
        { key: 'kind', label: 'Tipo', type: 'select', options: EMAIL_KIND },
        { key: 'status', label: 'Stato', type: 'select', options: EMAIL_STATUS },
        { key: 'clicks', label: 'Clic', type: 'number' },
        ...personFields('person.'),
      ],
      ready: [
        { key: 'sent', label: 'Inviate', unit: 'count' },
        { key: 'delivered', label: 'Consegnate', unit: 'count' },
        { key: 'opened', label: 'Aperte', unit: 'count' },
        { key: 'clicked', label: 'Cliccate', unit: 'count' },
        { key: 'unsubscribed', label: 'Disiscritte', unit: 'count' },
        { key: 'open_rate', label: 'Tasso di apertura', unit: 'percent' },
        { key: 'click_rate', label: 'Tasso di clic', unit: 'percent' },
      ],
    },
    {
      key: 'automations',
      label: 'Automazioni',
      example: 'Persone entrate ogni settimana, uscite e motivi, per automazione.',
      area: 'automations',
      module: 'campaigns',
      countLabel: 'Entrate',
      entity: 'contact',
      dateField: 'entered_at',
      fields: [
        { key: 'entered_at', label: 'Data di entrata', type: 'date' },
        { key: 'automation', label: 'Automazione', type: 'text' },
        { key: 'status', label: 'Stato', type: 'select', options: ENROLL_STATUS },
        { key: 'exit_reason', label: 'Motivo di uscita', type: 'text' },
      ],
      ready: [
        { key: 'inside', label: 'Dentro ora', unit: 'count' },
        { key: 'done', label: 'Arrivate alla fine', unit: 'count' },
        { key: 'exited', label: 'Uscite', unit: 'count' },
      ],
    },
    {
      key: 'lists',
      label: 'Mailing list',
      example: 'Iscritti nuovi ogni mese, disiscritti, per lista.',
      area: 'lists',
      module: 'campaigns',
      countLabel: 'Iscrizioni',
      entity: 'contact',
      dateField: 'subscribed_at',
      fields: [
        { key: 'subscribed_at', label: 'Data di iscrizione', type: 'date' },
        { key: 'list', label: 'Lista', type: 'text' },
        { key: 'status', label: 'Stato', type: 'select', options: SUB_STATUS },
        { key: 'origin', label: 'Da dove', type: 'select', options: SUB_SOURCE },
      ],
      ready: [
        { key: 'subscribed', label: 'Iscritte ora', unit: 'count' },
        { key: 'unsubscribed', label: 'Disiscritte', unit: 'count' },
      ],
    },
    {
      key: 'deals',
      label: 'Trattative',
      example: 'Valore aperto per fase, trattative vinte ogni mese, motivi per cui si perdono.',
      area: 'sales',
      module: 'sales',
      countLabel: 'Trattative',
      entity: 'contact',
      dateField: 'created_at',
      fields: [
        { key: 'created_at', label: 'Data di creazione', type: 'date' },
        { key: 'expected_close_on', label: 'Chiusura prevista', type: 'date' },
        { key: 'closed_at', label: 'Data di chiusura (vinta o persa)', type: 'date' },
        { key: 'pipeline', label: 'Percorso', type: 'text' },
        { key: 'stage', label: 'Fase', type: 'text' },
        { key: 'outcome', label: 'Esito', type: 'select', options: DEAL_OUTCOME },
        { key: 'owner', label: 'Responsabile', type: 'text' },
        { key: 'lost_reason', label: 'Motivo della perdita', type: 'text' },
        { key: 'value', label: 'Valore', type: 'money' },
        { key: 'weighted', label: 'Valore pesato (per la probabilità della fase)', type: 'money' },
        { key: 'days_to_close', label: 'Giorni per chiudere', type: 'number' },
        ...personFields('person.'),
        { key: 'company.industry', label: 'Settore dell’azienda', type: 'text' },
        { key: 'company.revenue', label: 'Fatturato dell’azienda', type: 'money' },
      ],
      ready: [
        { key: 'open_value', label: 'Valore aperto', unit: 'euro' },
        { key: 'weighted_value', label: 'Valore pesato', unit: 'euro' },
        { key: 'won_value', label: 'Valore vinto', unit: 'euro' },
        { key: 'win_rate', label: 'Tasso di vittoria', unit: 'percent' },
        { key: 'avg_days_to_close', label: 'Tempo medio per chiudere (giorni)', unit: 'number' },
        { key: 'open', label: 'Trattative aperte', unit: 'count' },
        { key: 'won', label: 'Trattative vinte', unit: 'count' },
        { key: 'lost', label: 'Trattative perse', unit: 'count' },
      ],
    },
    {
      key: 'quotes',
      label: 'Preventivi',
      example: 'Preventivi inviati ogni mese, quanti accettati, in quanti giorni rispondono i clienti.',
      area: 'sales',
      module: 'sales',
      countLabel: 'Preventivi',
      entity: 'contact',
      dateField: 'sent_at',
      fields: [
        { key: 'sent_at', label: 'Data di invio', type: 'date' },
        { key: 'status', label: 'Stato', type: 'select', options: QUOTE_STATUS },
        { key: 'taxable', label: 'Totale imponibile', type: 'money' },
        { key: 'total', label: 'Totale con IVA', type: 'money' },
        { key: 'days_to_answer', label: 'Giorni per la risposta', type: 'number' },
        ...personFields('person.'),
      ],
      ready: [
        { key: 'accepted', label: 'Preventivi accettati', unit: 'count' },
        { key: 'acceptance_rate', label: 'Tasso di accettazione', unit: 'percent' },
        { key: 'accepted_value', label: 'Imponibile accettato', unit: 'euro' },
      ],
    },
    {
      key: 'quote_lines',
      label: 'Righe dei preventivi',
      example: 'I prodotti e servizi più messi nei preventivi, per quantità o importo.',
      area: 'sales',
      module: 'sales',
      countLabel: 'Righe',
      entity: 'contact',
      dateField: 'sent_at',
      fields: [
        { key: 'product', label: 'Prodotto o servizio', type: 'text' },
        { key: 'sent_at', label: 'Data di invio', type: 'date' },
        { key: 'status', label: 'Stato del preventivo', type: 'select', options: QUOTE_STATUS },
        { key: 'quantity', label: 'Quantità', type: 'number' },
        { key: 'amount', label: 'Importo (IVA esclusa)', type: 'money' },
      ],
      ready: [],
    },
  ]
}

export function sourceOf(key: string, catalog = sourceCatalog()): SourceSpec | undefined {
  return catalog.find(s => s.key === key)
}
