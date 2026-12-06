import type { CustomFieldDef } from '@/features/custom-fields/validate'
import { STAGE_LABEL } from '@/features/stages/stages'
import { LEVEL_LABEL } from '@/features/loyalty/rules'
import type { Area } from '@/features/members/permissions'
import { SOURCE_LABEL } from '@/lib/format'
import { CAMPAIGN_KIND_INFO } from '@/features/campaigns/kinds'
import { CHECK_TEXT, GROUP_LABEL } from '@/features/seo/texts'
import { CHANNELS, SOCIAL_CHANNELS, STATE_LABEL } from '@/features/social/channels'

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
  'contracts',
  'seo',
  'events',
  'tasks',
  'stages',
  'forms',
  'pages',
  'products',
  'product_pairs',
  'social',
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

export type ReportModule = 'orders' | 'loyalty' | 'campaigns' | 'sales' | 'events' | 'contracts'

export type SourceSpec = {
  key: SourceKey
  label: string
  /** One example, shown under the source in the builder. */
  example: string
  /** The part of the CRM the role must see. */
  area: Area
  /** The module that must be on, if any; with a list, at least one of them. */
  module?: ReportModule | ReportModule[]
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
const CAMPAIGN_KIND: Record<string, string> = Object.fromEntries(Object.entries(CAMPAIGN_KIND_INFO).map(([k, v]) => [k, v.label]))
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
const SOCIAL_CHANNEL = Object.fromEntries(SOCIAL_CHANNELS.map(c => [c, CHANNELS[c].label]))
const SOCIAL_STATE = { ...STATE_LABEL, late: 'In ritardo' }
const PAGE_SOURCE: Record<string, string> = { campaign: 'Campagne e email', social: 'Social', qr: 'QR code', other: 'Altro (link diretto, Google…)' }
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
  event: 'Da un evento',
}
const EVENT_TYPE: Record<string, string> = { promo: 'Promozione', live: 'Dal vivo' }
const EVENT_STATUS: Record<string, string> = { invited: 'Invitata', registered: 'Iscritta', present: 'Presente' }
const TASK_STATUS: Record<string, string> = { todo: 'Da fare', doing: 'In corso', done: 'Fatta' }
const TASK_PRIORITY: Record<string, string> = { low: 'Bassa', normal: 'Normale', high: 'Alta' }
const PRODUCT_ORIGIN: Record<string, string> = { order: 'Ordine', quote: 'Preventivo accettato' }
const WEEKDAY: Record<string, string> = { '1': 'Lunedì', '2': 'Martedì', '3': 'Mercoledì', '4': 'Giovedì', '5': 'Venerdì', '6': 'Sabato', '7': 'Domenica' }
const HOUR: Record<string, string> = Object.fromEntries(Array.from({ length: 24 }, (_, h) => [String(h).padStart(2, '0'), `Ore ${h}`]))
const FROM_STAGE: Record<string, string> = { new: 'Entrata nel CRM', ...STAGE_LABEL }
/** "lead>customer" → "Lead → Cliente"; from "new" it reads "Entrata come Lead". */
const STAGE_MOVE: Record<string, string> = Object.fromEntries(
  Object.keys(FROM_STAGE).flatMap(a =>
    Object.keys(STAGE_LABEL)
      .filter(b => a !== b)
      .map(b => [`${a}>${b}`, a === 'new' ? `Entrata come ${STAGE_LABEL[b as keyof typeof STAGE_LABEL]}` : `${FROM_STAGE[a]} → ${STAGE_LABEL[b as keyof typeof STAGE_LABEL]}`]),
  ),
)
const SUB_STATUS: Record<string, string> = { pending: 'Da confermare', subscribed: 'Iscritta', unsubscribed: 'Disiscritta' }
const DEAL_OUTCOME: Record<string, string> = { open: 'Aperta', won: 'Vinta', lost: 'Persa' }
const CONTRACT_STATUS: Record<string, string> = { draft: 'Bozza', active: 'Attivo', expired: 'Scaduto', cancelled: 'Disdetto' }
const SEO_TRIGGER: Record<string, string> = { manual: 'A mano', monthly: 'Del mese' }
const SEO_PROBLEM: Record<string, string> = Object.fromEntries(Object.entries(CHECK_TEXT).map(([k, v]) => [k, v.title]))
const CONTRACT_FREQUENCY: Record<string, string> = { once: 'Una volta', month: 'Al mese', year: 'All’anno' }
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
        { key: 'stage_days', label: 'Giorni nella fase attuale', type: 'number' },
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
        { key: 'name', label: 'Nome', type: 'text' },
        { key: 'industry', label: 'Settore', type: 'text' },
        { key: 'stage', label: 'Fase', type: 'select', options: STAGE_LABEL },
        { key: 'city', label: 'Città', type: 'text' },
        { key: 'province', label: 'Provincia', type: 'select' },
        { key: 'region', label: 'Regione', type: 'select' },
        { key: 'tag', label: 'Etichetta', type: 'select', splitOnly: true },
        { key: 'annual_revenue', label: 'Fatturato annuo', type: 'money' },
        { key: 'people', label: 'Persone collegate', type: 'number' },
        { key: 'spent', label: 'Speso in tutto', type: 'money', area: 'orders' },
        { key: 'seo_score', label: 'Punteggio SEO del sito', type: 'number', area: 'seo' },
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
        { key: 'campaign_kind', label: 'Tipo di campagna', type: 'select', options: CAMPAIGN_KIND },
        { key: 'status', label: 'Stato', type: 'select', options: EMAIL_STATUS },
        { key: 'weekday', label: 'Giorno della settimana dell’invio', type: 'select', options: WEEKDAY },
        { key: 'hour', label: 'Ora dell’invio', type: 'select', options: HOUR },
        { key: 'clicks', label: 'Clic', type: 'number' },
        ...personFields('person.'),
      ],
      ready: [
        { key: 'sent', label: 'Inviate', unit: 'count' },
        { key: 'delivered', label: 'Consegnate', unit: 'count' },
        { key: 'opened', label: 'Aperte', unit: 'count' },
        { key: 'clicked', label: 'Cliccate', unit: 'count' },
        { key: 'unsubscribed', label: 'Disiscritte', unit: 'count' },
        { key: 'complained', label: 'Segnalate come spam', unit: 'count' },
        { key: 'open_rate', label: 'Tasso di apertura', unit: 'percent' },
        { key: 'click_rate', label: 'Tasso di clic', unit: 'percent' },
        { key: 'unsubscribe_rate', label: 'Tasso di disiscrizione', unit: 'percent' },
        { key: 'complaint_rate', label: 'Tasso di segnalazioni come spam', unit: 'percent' },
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
    {
      key: 'contracts',
      label: 'Contratti',
      example: 'Valore all’anno dei contratti attivi per tipo, contratti che finiscono ogni mese, disdette.',
      area: 'sales',
      module: 'contracts',
      countLabel: 'Contratti',
      entity: 'contact',
      dateField: 'starts_on',
      fields: [
        { key: 'starts_on', label: 'Data di inizio', type: 'date' },
        { key: 'ends_on', label: 'Data di fine', type: 'date' },
        { key: 'signed_on', label: 'Data della firma', type: 'date' },
        { key: 'kind', label: 'Tipo', type: 'text' },
        { key: 'status', label: 'Stato', type: 'select', options: CONTRACT_STATUS },
        { key: 'frequency', label: 'Ogni quanto si paga', type: 'select', options: CONTRACT_FREQUENCY },
        { key: 'tacit', label: 'Rinnovo tacito', type: 'bool' },
        { key: 'owner', label: 'Responsabile', type: 'text' },
        { key: 'cancel_reason', label: 'Motivo della disdetta', type: 'text' },
        { key: 'value', label: 'Valore', type: 'money' },
        { key: 'annual_value', label: 'Valore all’anno', type: 'money' },
        { key: 'renewals', label: 'Rinnovi', type: 'number' },
        ...personFields('person.'),
      ],
      ready: [
        { key: 'active_annual_value', label: 'Valore all’anno dei contratti attivi', unit: 'euro' },
        { key: 'active', label: 'Contratti attivi', unit: 'count' },
        { key: 'ending_90', label: 'Finiscono entro 90 giorni', unit: 'count' },
        { key: 'cancelled', label: 'Contratti disdetti', unit: 'count' },
        { key: 'renewed', label: 'Rinnovi fatti', unit: 'count' },
      ],
    },
    {
      key: 'seo',
      label: 'Analisi SEO',
      example: 'Il punteggio medio dei siti seguiti nel tempo, i problemi più comuni, i siti peggiorati.',
      area: 'seo',
      countLabel: 'Analisi',
      entity: 'company',
      dateField: 'finished_at',
      fields: [
        { key: 'finished_at', label: 'Data dell’analisi', type: 'date' },
        { key: 'site', label: 'Sito', type: 'text' },
        { key: 'company', label: 'Azienda', type: 'text' },
        { key: 'trigger', label: 'Tipo di analisi', type: 'select', options: SEO_TRIGGER },
        { key: 'latest', label: 'Ultima analisi del sito', type: 'bool' },
        { key: 'problem', label: 'Problema', type: 'select', options: SEO_PROBLEM, splitOnly: true },
        { key: 'score', label: 'Punteggio', type: 'number' },
        { key: 'delta', label: 'Punti rispetto all’analisi prima', type: 'number' },
        ...Object.entries(GROUP_LABEL).map(([g, label]) => ({ key: `group_${g}`, label: `Punteggio: ${label}`, type: 'number' as const })),
      ],
      ready: [
        { key: 'avg_score', label: 'Punteggio medio', unit: 'number' },
        { key: 'sites', label: 'Siti analizzati', unit: 'count' },
        { key: 'worse', label: 'Siti peggiorati', unit: 'count' },
        { key: 'low', label: 'Siti sotto 50', unit: 'count' },
      ],
    },
    {
      key: 'events',
      label: 'Eventi',
      example: 'Invitati, iscritti e presenti per evento, la presenza nel tempo.',
      area: 'campaigns',
      module: 'events',
      countLabel: 'Persone dell’evento',
      entity: 'contact',
      dateField: 'event_on',
      fields: [
        { key: 'event_on', label: 'Data dell’evento', type: 'date' },
        { key: 'event', label: 'Evento', type: 'text' },
        { key: 'type', label: 'Tipo di evento', type: 'select', options: EVENT_TYPE },
        { key: 'status', label: 'Stato della persona', type: 'select', options: EVENT_STATUS },
        ...personFields('person.'),
      ],
      ready: [
        { key: 'registered', label: 'Iscritte (con le presenti)', unit: 'count' },
        { key: 'present', label: 'Presenti', unit: 'count' },
        { key: 'presence_rate', label: 'Presenza (presenti su iscritte)', unit: 'percent' },
        { key: 'new_people', label: 'Persone nuove arrivate dagli eventi', unit: 'count' },
      ],
    },
    {
      key: 'tasks',
      label: 'Attività del team',
      example: 'Attività da fare e in ritardo per persona, quante si chiudono in tempo.',
      area: 'tasks',
      countLabel: 'Attività',
      entity: 'contact',
      dateField: 'created_at',
      fields: [
        { key: 'created_at', label: 'Data di creazione', type: 'date' },
        { key: 'due_on', label: 'Scadenza', type: 'date' },
        { key: 'done_at', label: 'Data in cui è fatta', type: 'date' },
        { key: 'assignee', label: 'Assegnata a', type: 'text' },
        { key: 'status', label: 'Stato', type: 'select', options: TASK_STATUS },
        { key: 'priority', label: 'Priorità', type: 'select', options: TASK_PRIORITY },
        { key: 'late', label: 'In ritardo', type: 'bool' },
        { key: 'days_to_done', label: 'Giorni per farla', type: 'number' },
      ],
      ready: [
        { key: 'open', label: 'Da fare', unit: 'count' },
        { key: 'done', label: 'Fatte', unit: 'count' },
        { key: 'late', label: 'In ritardo', unit: 'count' },
        { key: 'on_time_rate', label: 'Fatte in tempo', unit: 'percent' },
        { key: 'avg_days_to_done', label: 'Giorni medi per farle', unit: 'number' },
      ],
    },
    {
      key: 'stages',
      label: 'Fasi delle persone',
      example: 'Quante persone passano da lead a cliente e in quanto tempo.',
      area: 'contacts',
      countLabel: 'Passaggi',
      entity: 'contact',
      dateField: 'moved_at',
      fields: [
        { key: 'moved_at', label: 'Data del passaggio', type: 'date' },
        { key: 'move', label: 'Passaggio', type: 'select', options: STAGE_MOVE },
        { key: 'from', label: 'Da fase', type: 'select', options: FROM_STAGE },
        { key: 'to', label: 'A fase', type: 'select', options: STAGE_LABEL },
        { key: 'estimated', label: 'Stimato (prima del 30/11/2026)', type: 'bool' },
        { key: 'days_before', label: 'Giorni nella fase prima', type: 'number' },
        ...personFields('person.').filter(f => f.key !== 'person.stage'),
      ],
      ready: [
        { key: 'people', label: 'Persone diverse', unit: 'count' },
        { key: 'new_customers', label: 'Diventate clienti', unit: 'count' },
        { key: 'customer_rate', label: 'Clienti su persone entrate', unit: 'percent' },
        { key: 'typical_days', label: 'Tempo tipico nella fase prima (giorni)', unit: 'number' },
      ],
    },
    {
      key: 'forms',
      label: 'Moduli',
      example: 'Invii dei moduli del sito ogni mese, quante persone nuove portano.',
      area: 'contacts',
      countLabel: 'Invii',
      entity: 'contact',
      dateField: 'submitted_at',
      fields: [
        { key: 'submitted_at', label: 'Data dell’invio', type: 'date' },
        { key: 'form', label: 'Modulo', type: 'text' },
        { key: 'page', label: 'Landing page', type: 'text' },
        { key: 'new_person', label: 'Persona nuova', type: 'bool' },
        ...personFields('person.'),
      ],
      ready: [
        { key: 'people', label: 'Persone diverse', unit: 'count' },
        { key: 'new_people', label: 'Persone nuove', unit: 'count' },
      ],
    },
    {
      key: 'pages',
      label: 'Landing page',
      example: 'Le visite di ogni landing page, gli invii del modulo e quanti visitatori lo mandano.',
      area: 'sites',
      countLabel: 'Righe',
      entity: 'contact',
      dateField: 'day',
      fields: [
        { key: 'day', label: 'Giorno', type: 'date' },
        { key: 'page', label: 'Pagina', type: 'text' },
        { key: 'from', label: 'Da dove arrivano', type: 'select', options: PAGE_SOURCE },
        { key: 'visits', label: 'Visite', type: 'number' },
        { key: 'submissions', label: 'Invii del modulo', type: 'number' },
      ],
      ready: [
        { key: 'visits', label: 'Visite', unit: 'count' },
        { key: 'people', label: 'Persone (con il sì ai cookie)', unit: 'count' },
        { key: 'submissions', label: 'Invii del modulo', unit: 'count' },
        { key: 'rate', label: 'Invii su visite', unit: 'percent' },
      ],
    },
    {
      key: 'products',
      label: 'Prodotti',
      example: 'I prodotti più venduti, dagli ordini e dai preventivi accettati, e quanti clienti li comprano.',
      area: 'products',
      module: ['orders', 'sales'],
      countLabel: 'Righe',
      entity: 'contact',
      dateField: 'sold_at',
      fields: [
        { key: 'product', label: 'Prodotto', type: 'text' },
        { key: 'sold_at', label: 'Data della vendita', type: 'date' },
        { key: 'origin', label: 'Da dove', type: 'select', options: PRODUCT_ORIGIN },
        { key: 'quantity', label: 'Quantità', type: 'number' },
        { key: 'amount', label: 'Incasso (IVA esclusa nei preventivi)', type: 'money' },
      ],
      ready: [
        { key: 'customers', label: 'Clienti diversi', unit: 'count' },
        { key: 'sold', label: 'Quantità venduta', unit: 'number' },
        { key: 'revenue', label: 'Incasso', unit: 'euro' },
      ],
    },
    {
      key: 'product_pairs',
      label: 'Prodotti comprati insieme',
      example: 'Le coppie di prodotti che finiscono più spesso nello stesso ordine.',
      area: 'orders',
      module: 'orders',
      countLabel: 'Coppie',
      entity: 'contact',
      dateField: 'ordered_at',
      fields: [
        { key: 'pair', label: 'Coppia di prodotti', type: 'text' },
        { key: 'ordered_at', label: 'Data dell’ordine', type: 'date' },
      ],
      ready: [{ key: 'orders', label: 'Ordini con la coppia', unit: 'count' }],
    },
    {
      key: 'social',
      label: 'Social',
      example: 'I post per canale e per stato, quanti escono in orario, le visite che portano e i numeri scritti a mano.',
      area: 'social',
      countLabel: 'Post per canale',
      entity: 'contact',
      dateField: 'scheduled_at',
      fields: [
        { key: 'scheduled_at', label: 'Giorno del post', type: 'date' },
        { key: 'published_at', label: 'Data in cui è pubblicato', type: 'date' },
        { key: 'post', label: 'Post', type: 'text' },
        { key: 'channel', label: 'Canale', type: 'select', options: SOCIAL_CHANNEL },
        { key: 'state', label: 'Stato', type: 'select', options: SOCIAL_STATE },
        { key: 'owner', label: 'Chi lo pubblica', type: 'text' },
        { key: 'on_time', label: 'Pubblicato in orario (entro un giorno)', type: 'bool' },
        { key: 'visits', label: 'Visite alla landing page', type: 'number' },
        { key: 'reach', label: 'Persone raggiunte (scritte a mano)', type: 'number' },
        { key: 'likes', label: 'Mi piace (scritti a mano)', type: 'number' },
        { key: 'comments', label: 'Commenti (scritti a mano)', type: 'number' },
        { key: 'shares', label: 'Condivisioni (scritte a mano)', type: 'number' },
      ],
      ready: [
        { key: 'posts', label: 'Post', unit: 'count' },
        { key: 'published', label: 'Post pubblicati', unit: 'count' },
        { key: 'on_time_rate', label: 'Pubblicati in orario', unit: 'percent' },
        { key: 'visits', label: 'Visite dai post', unit: 'count' },
        { key: 'reach', label: 'Persone raggiunte', unit: 'number' },
        { key: 'likes', label: 'Mi piace', unit: 'number' },
      ],
    },
  ]
}

export function sourceOf(key: string, catalog = sourceCatalog()): SourceSpec | undefined {
  return catalog.find(s => s.key === key)
}
