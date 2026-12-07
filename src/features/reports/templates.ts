import type { Modules } from '@/db/schema'
import type { RoleGrant } from '@/features/members/permissions'
import { validateSpec, type ReportSpec } from './spec'
import type { SourceKey, SourceSpec } from './catalog'

// Ready-made dashboards (plan tappa 6, Task 10; design §7.3): made with one click, then changed like any other.
// Each tile becomes a saved report of its own. "Trattative" came with tappa 7.

export type TemplateTile = {
  name: string
  spec: ReportSpec
  width: 3 | 6 | 9 | 12
  height: 1 | 2 | 3 | 4
  /** A module the tile needs beyond its source (e.g. the loyalty level of people). */
  needs?: 'orders' | 'loyalty' | 'campaigns' | 'sales'
}
export type TemplateGroup = 'vendite' | 'clienti' | 'email' | 'eventi' | 'team'
export const TEMPLATE_GROUPS: { key: TemplateGroup; label: string }[] = [
  { key: 'vendite', label: 'Vendite' },
  { key: 'clienti', label: 'Clienti' },
  { key: 'email', label: 'Email, liste e social' },
  { key: 'eventi', label: 'Eventi' },
  { key: 'team', label: 'Team' },
]

/** "Vedi i numeri" from a page (an event, a campaign…): the field each source names that thing with. */
export type TemplateFocus = { label: string; fields: Partial<Record<SourceKey, string>> }

export type DashboardTemplate = {
  key: string
  name: string
  description: string
  group: TemplateGroup
  /** The source whose rows say the template has something to show, and what to do when it has none. */
  data: { source: SourceKey; empty: string }
  /** By URL parameter (`?evento=Fiera`): the dashboard of one thing, with only the tiles about it. */
  focus?: Record<string, TemplateFocus>
  tiles: TemplateTile[]
}

const year = { preset: '12m' } as const
const month = { preset: '30g' } as const
const quarter = { preset: '90g' } as const

const always = { preset: 'tutto' } as const

export const DASHBOARD_TEMPLATES: DashboardTemplate[] = [
  {
    key: 'trattative',
    group: 'vendite',
    data: { source: 'deals', empty: 'Crea la prima trattativa per vedere questi numeri.' },
    name: 'Trattative',
    description: 'Quanto c’è in ballo e in quale fase, cosa si vince ogni mese, chi chiude di più, perché si perde.',
    tiles: [
      {
        name: 'Valore aperto',
        width: 6,
        height: 1,
        spec: { source: 'deals', measure: { ready: 'open_value' }, split: [], period: always, chart: { type: 'number' } },
      },
      {
        name: 'Valore pesato',
        width: 3,
        height: 1,
        spec: { source: 'deals', measure: { ready: 'weighted_value' }, split: [], period: always, chart: { type: 'number' } },
      },
      {
        name: 'Tasso di vittoria',
        width: 3,
        height: 1,
        spec: { source: 'deals', measure: { ready: 'win_rate' }, split: [], period: year, chart: { type: 'number' } },
      },
      {
        name: 'Valore aperto per fase',
        width: 12,
        height: 2,
        spec: { source: 'deals', measure: { ready: 'open_value' }, split: [{ field: 'stage' }], period: always, chart: { type: 'bar' } },
      },
      {
        name: 'Vinte nel tempo',
        width: 12,
        height: 2,
        spec: { source: 'deals', measure: { ready: 'won_value' }, split: [{ field: 'closed_at', grain: 'month' }], period: year, chart: { type: 'line' } },
      },
      {
        name: 'Tasso di vittoria per responsabile',
        width: 6,
        height: 2,
        spec: { source: 'deals', measure: { ready: 'win_rate' }, split: [{ field: 'owner' }], period: year, chart: { type: 'bar', horizontal: true } },
      },
      {
        name: 'Motivi di perdita',
        width: 6,
        height: 2,
        spec: { source: 'deals', measure: { ready: 'lost' }, split: [{ field: 'lost_reason' }], period: year, chart: { type: 'bar', horizontal: true } },
      },
      {
        name: 'Preventivi per stato',
        width: 6,
        height: 2,
        spec: { source: 'quotes', measure: { op: 'count' }, split: [{ field: 'status' }], period: year, chart: { type: 'pie', donut: true } },
      },
      {
        name: 'Tasso di accettazione dei preventivi',
        width: 6,
        height: 2,
        spec: { source: 'quotes', measure: { ready: 'acceptance_rate' }, split: [{ field: 'sent_at', grain: 'month' }], period: year, chart: { type: 'line' } },
      },
    ],
  },
  {
    key: 'contratti',
    group: 'vendite',
    data: { source: 'contracts', empty: 'Scrivi il primo contratto per vedere questi numeri.' },
    name: 'Contratti',
    description: 'Quanto valgono all’anno i contratti attivi, quali finiscono presto, di che tipo sono, quanti si disdicono.',
    tiles: [
      {
        name: 'Valore all’anno dei contratti attivi',
        width: 6,
        height: 1,
        spec: { source: 'contracts', measure: { ready: 'active_annual_value' }, split: [], period: always, chart: { type: 'number' } },
      },
      {
        name: 'Contratti attivi',
        width: 3,
        height: 1,
        spec: { source: 'contracts', measure: { ready: 'active' }, split: [], period: always, chart: { type: 'number' } },
      },
      {
        name: 'Finiscono entro 90 giorni',
        width: 3,
        height: 1,
        spec: { source: 'contracts', measure: { ready: 'ending_90' }, split: [], period: always, chart: { type: 'number' } },
      },
      {
        name: 'Valore all’anno per tipo',
        width: 6,
        height: 2,
        spec: { source: 'contracts', measure: { ready: 'active_annual_value' }, split: [{ field: 'kind' }], period: always, chart: { type: 'bar', horizontal: true } },
      },
      {
        name: 'Contratti attivi per mese di fine',
        width: 6,
        height: 2,
        spec: { source: 'contracts', measure: { ready: 'active' }, split: [{ field: 'ends_on', grain: 'month' }], period: always, chart: { type: 'bar' } },
      },
      {
        name: 'Motivi delle disdette',
        width: 12,
        height: 2,
        spec: { source: 'contracts', measure: { ready: 'cancelled' }, split: [{ field: 'cancel_reason' }], period: year, chart: { type: 'bar', horizontal: true } },
      },
    ],
  },
  {
    key: 'vendite',
    group: 'vendite',
    data: { source: 'orders', empty: 'Registra il primo ordine per vedere questi numeri.' },
    name: 'Vendite',
    description: 'Quanto vendi, come cambia mese per mese, da quali canali e prodotti, in quali regioni.',
    tiles: [
      {
        name: 'Venduto',
        width: 6,
        height: 1,
        spec: { source: 'orders', measure: { op: 'sum', field: 'total' }, split: [], period: month, chart: { type: 'number' } },
      },
      {
        name: 'Spesa media per cliente',
        width: 6,
        height: 1,
        spec: { source: 'orders', measure: { ready: 'avg_per_customer' }, split: [], period: month, chart: { type: 'number' } },
      },
      {
        name: 'Vendite nel tempo',
        width: 12,
        height: 2,
        spec: {
          source: 'orders',
          measure: { op: 'sum', field: 'total' },
          split: [{ field: 'ordered_at', grain: 'month' }],
          period: year,
          chart: { type: 'line' },
        },
      },
      {
        name: 'Vendite per canale',
        width: 6,
        height: 2,
        spec: { source: 'orders', measure: { op: 'sum', field: 'total' }, split: [{ field: 'channel' }], period: month, chart: { type: 'pie', donut: true } },
      },
      {
        name: 'Prodotti più venduti',
        width: 6,
        height: 2,
        spec: {
          source: 'order_lines',
          measure: { op: 'sum', field: 'quantity' },
          split: [{ field: 'product' }],
          period: month,
          chart: { type: 'bar', horizontal: true },
        },
      },
      {
        name: 'Vendite per regione',
        width: 12,
        height: 3,
        spec: { source: 'orders', measure: { op: 'sum', field: 'total' }, split: [{ field: 'person.region' }], period: month, chart: { type: 'map' } },
      },
    ],
  },
  {
    key: 'clienti',
    group: 'clienti',
    data: { source: 'contacts', empty: 'Aggiungi o importa i tuoi contatti per vedere questi numeri.' },
    name: 'Clienti',
    description: 'Quanti clienti nuovi arrivano, da dove, dove vivono, quanto spendono e quanti tornano.',
    tiles: [
      {
        name: 'Clienti nuovi nel tempo',
        width: 12,
        height: 2,
        spec: { source: 'contacts', measure: { op: 'count' }, split: [{ field: 'created_at', grain: 'month' }], period: year, chart: { type: 'bar' } },
      },
      {
        name: 'Clienti per origine',
        width: 6,
        height: 2,
        spec: { source: 'contacts', measure: { op: 'count' }, split: [{ field: 'source' }], chart: { type: 'pie', donut: true } },
      },
      {
        name: 'Clienti per regione',
        width: 6,
        height: 3,
        spec: { source: 'contacts', measure: { op: 'count' }, split: [{ field: 'region' }], chart: { type: 'map' } },
      },
      {
        name: 'Clienti per fascia di speso',
        width: 6,
        height: 2,
        needs: 'orders',
        spec: { source: 'contacts', measure: { op: 'count' }, split: [{ field: 'spent', bands: [50, 200, 500] }], chart: { type: 'bar' } },
      },
      {
        name: 'Clienti che tornano',
        width: 6,
        height: 2,
        needs: 'orders',
        spec: { source: 'contacts', measure: { op: 'count' }, split: [{ field: 'order_count', bands: [1, 2] }], chart: { type: 'pie', donut: true } },
      },
      {
        name: 'Consenso alle email promozionali',
        width: 6,
        height: 2,
        spec: { source: 'contacts', measure: { op: 'count' }, split: [{ field: 'consent_email' }], chart: { type: 'pie', donut: true } },
      },
    ],
  },
  {
    key: 'provenienza',
    group: 'clienti',
    data: { source: 'contacts', empty: 'Aggiungi o importa i tuoi contatti per vedere questi numeri.' },
    name: 'Da dove arrivano i clienti',
    description: 'I canali che portano persone e clienti: analisi del sito, social, passaparola, pubblicità. Con "Farsi trovare" anche la provenienza scritta dal sito.',
    tiles: [
      {
        name: 'Persone arrivate per canale',
        width: 6,
        height: 2,
        spec: { source: 'contacts', measure: { op: 'count' }, split: [{ field: 'custom.provenienza' }], top: 10, period: year, chart: { type: 'bar', horizontal: true } },
      },
      {
        name: 'Clienti per canale',
        width: 6,
        height: 2,
        spec: {
          source: 'contacts',
          measure: { op: 'count' },
          split: [{ field: 'custom.provenienza' }],
          only: { field: 'stage', values: ['customer', 'loyal'] },
          top: 10,
          period: year,
          chart: { type: 'bar', horizontal: true },
        },
      },
      {
        name: 'Persone arrivate ogni mese, per origine',
        width: 12,
        height: 2,
        spec: { source: 'contacts', measure: { op: 'count' }, split: [{ field: 'created_at', grain: 'month' }, { field: 'source' }], period: year, chart: { type: 'bar', stacked: true } },
      },
      { name: 'Diventate clienti', width: 6, height: 1, spec: { source: 'stages', measure: { ready: 'new_customers' }, split: [], period: year, chart: { type: 'number' } } },
      { name: 'Clienti su persone entrate', width: 6, height: 1, spec: { source: 'stages', measure: { ready: 'customer_rate' }, split: [], period: year, chart: { type: 'number' } } },
    ],
  },
  {
    key: 'fedelta',
    group: 'clienti',
    data: { source: 'loyalty', empty: 'Dai i primi punti fedeltà per vedere questi numeri.' },
    name: 'Fedeltà',
    description: 'Gli iscritti per livello, i punti dati e riscattati, i premi più richiesti.',
    tiles: [
      {
        name: 'Persone per livello',
        width: 6,
        height: 2,
        needs: 'loyalty',
        spec: { source: 'contacts', measure: { op: 'count' }, split: [{ field: 'loyalty_level' }], chart: { type: 'bar' } },
      },
      {
        name: 'Persone con movimenti di punti',
        width: 6,
        height: 1,
        spec: { source: 'loyalty', measure: { ready: 'members' }, split: [], period: month, chart: { type: 'number' } },
      },
      {
        name: 'Punti dati nel tempo',
        width: 6,
        height: 2,
        spec: {
          source: 'loyalty',
          measure: { ready: 'points_given' },
          split: [{ field: 'created_at', grain: 'month' }],
          period: year,
          chart: { type: 'line' },
        },
      },
      {
        name: 'Punti riscattati nel tempo',
        width: 6,
        height: 2,
        spec: { source: 'loyalty', measure: { ready: 'points_used' }, split: [{ field: 'created_at', grain: 'month' }], period: year, chart: { type: 'line' } },
      },
      {
        name: 'Premi più riscattati',
        width: 6,
        height: 2,
        spec: { source: 'loyalty', measure: { ready: 'points_used' }, split: [{ field: 'reward' }], period: year, chart: { type: 'bar', horizontal: true } },
      },
      {
        name: 'Movimenti di punti per tipo',
        width: 12,
        height: 2,
        spec: {
          source: 'loyalty',
          measure: { op: 'count' },
          split: [{ field: 'created_at', grain: 'month' }, { field: 'kind' }],
          period: year,
          chart: { type: 'bar', stacked: true },
        },
      },
    ],
  },
  {
    key: 'campagne',
    group: 'email',
    data: { source: 'emails', empty: 'Manda la prima campagna per vedere questi numeri.' },
    name: 'Campagne e automazioni',
    description: 'Le email inviate, quante si aprono e si cliccano, gli iscritti alle liste, le persone nelle automazioni.',
    tiles: [
      {
        name: 'Email inviate nel tempo',
        width: 12,
        height: 2,
        spec: { source: 'emails', measure: { ready: 'sent' }, split: [{ field: 'sent_at', grain: 'week' }], period: quarter, chart: { type: 'bar' } },
      },
      {
        name: 'Tasso di apertura per campagna',
        width: 6,
        height: 2,
        spec: { source: 'emails', measure: { ready: 'open_rate' }, split: [{ field: 'from' }], period: quarter, chart: { type: 'bar', horizontal: true } },
      },
      {
        name: 'Tasso di clic per campagna',
        width: 6,
        height: 2,
        spec: { source: 'emails', measure: { ready: 'click_rate' }, split: [{ field: 'from' }], period: quarter, chart: { type: 'bar', horizontal: true } },
      },
      {
        name: 'Iscrizioni alle liste nel tempo',
        width: 6,
        height: 2,
        spec: { source: 'lists', measure: { op: 'count' }, split: [{ field: 'subscribed_at', grain: 'month' }], period: year, chart: { type: 'line' } },
      },
      {
        name: 'Persone dentro le automazioni',
        width: 6,
        height: 2,
        spec: { source: 'automations', measure: { ready: 'inside' }, split: [{ field: 'automation' }], chart: { type: 'bar', horizontal: true } },
      },
    ],
  },
  {
    key: 'aziende',
    name: 'Aziende',
    description: 'Le aziende per fase, regione e settore, quante ne arrivano ogni mese, le dieci che spendono di più.',
    group: 'clienti',
    data: { source: 'companies', empty: 'Aggiungi le aziende dei tuoi clienti per vedere questi numeri.' },
    tiles: [
      { name: 'Aziende per fase', width: 6, height: 2, spec: { source: 'companies', measure: { op: 'count' }, split: [{ field: 'stage' }], chart: { type: 'pie', donut: true } } },
      {
        name: 'Aziende nuove ogni mese',
        width: 6,
        height: 2,
        spec: { source: 'companies', measure: { op: 'count' }, split: [{ field: 'created_at', grain: 'month' }], period: year, chart: { type: 'line' } },
      },
      { name: 'Aziende per regione', width: 6, height: 2, spec: { source: 'companies', measure: { op: 'count' }, split: [{ field: 'region' }], chart: { type: 'map' } } },
      {
        name: 'Aziende per settore',
        width: 6,
        height: 2,
        spec: { source: 'companies', measure: { op: 'count' }, split: [{ field: 'industry' }], top: 10, chart: { type: 'bar', horizontal: true } },
      },
      {
        name: 'Le 10 aziende che spendono di più',
        width: 12,
        height: 2,
        needs: 'orders',
        spec: { source: 'companies', measure: { op: 'sum', field: 'spent' }, split: [{ field: 'name' }], top: 10, chart: { type: 'bar', horizontal: true } },
      },
    ],
  },
  {
    key: 'prodotti',
    name: 'Prodotti',
    description: 'I prodotti più venduti, dagli ordini e dai preventivi accettati, l’incasso nel tempo, quelli comprati insieme.',
    group: 'vendite',
    data: { source: 'products', empty: 'Registra un ordine o un preventivo accettato per vedere questi numeri.' },
    tiles: [
      { name: 'Incasso dei prodotti', width: 6, height: 1, spec: { source: 'products', measure: { ready: 'revenue' }, split: [], period: year, chart: { type: 'number' } } },
      { name: 'Clienti che hanno comprato', width: 6, height: 1, spec: { source: 'products', measure: { ready: 'customers' }, split: [], period: year, chart: { type: 'number' } } },
      {
        name: 'I 10 prodotti più venduti',
        width: 6,
        height: 2,
        spec: { source: 'products', measure: { ready: 'sold' }, split: [{ field: 'product' }], top: 10, period: year, chart: { type: 'bar', horizontal: true } },
      },
      {
        name: 'Incasso ogni mese',
        width: 6,
        height: 2,
        spec: { source: 'products', measure: { ready: 'revenue' }, split: [{ field: 'sold_at', grain: 'month' }], period: year, chart: { type: 'line' } },
      },
      {
        name: 'Clienti per prodotto',
        width: 6,
        height: 2,
        spec: { source: 'products', measure: { ready: 'customers' }, split: [{ field: 'product' }], top: 10, period: year, chart: { type: 'bar', horizontal: true } },
      },
      {
        name: 'Prodotti comprati insieme',
        width: 6,
        height: 2,
        needs: 'orders',
        spec: { source: 'product_pairs', measure: { ready: 'orders' }, split: [{ field: 'pair' }], top: 10, period: year, chart: { type: 'bar', horizontal: true } },
      },
    ],
  },
  {
    key: 'email',
    name: 'Email',
    description: 'Consegnate, aperte, cliccate e disiscrizioni: per campagna, per tipo di campagna e nel tempo, con il giorno e l’ora dei clic.',
    group: 'email',
    data: { source: 'emails', empty: 'Manda la prima campagna per vedere questi numeri.' },
    focus: { campagna: { label: 'campagna', fields: { emails: 'from' } } },
    tiles: [
      { name: 'Consegnate', width: 3, height: 1, spec: { source: 'emails', measure: { ready: 'delivered' }, split: [], period: month, chart: { type: 'number' } } },
      { name: 'Tasso di apertura', width: 3, height: 1, spec: { source: 'emails', measure: { ready: 'open_rate' }, split: [], period: month, chart: { type: 'number' } } },
      { name: 'Tasso di clic', width: 3, height: 1, spec: { source: 'emails', measure: { ready: 'click_rate' }, split: [], period: month, chart: { type: 'number' } } },
      {
        name: 'Tasso di disiscrizione',
        width: 3,
        height: 1,
        spec: { source: 'emails', measure: { ready: 'unsubscribe_rate' }, split: [], period: month, chart: { type: 'number' } },
      },
      {
        name: 'Aperte ogni settimana',
        width: 6,
        height: 2,
        spec: { source: 'emails', measure: { ready: 'opened' }, split: [{ field: 'sent_at', grain: 'week' }], period: quarter, chart: { type: 'line' } },
      },
      {
        name: 'Cliccate ogni settimana',
        width: 6,
        height: 2,
        spec: { source: 'emails', measure: { ready: 'clicked' }, split: [{ field: 'sent_at', grain: 'week' }], period: quarter, chart: { type: 'line' } },
      },
      {
        name: 'Tasso di apertura per campagna',
        width: 6,
        height: 2,
        spec: { source: 'emails', measure: { ready: 'open_rate' }, split: [{ field: 'from' }], top: 10, period: quarter, chart: { type: 'bar', horizontal: true } },
      },
      {
        name: 'Tasso di clic per tipo di campagna',
        width: 6,
        height: 2,
        spec: { source: 'emails', measure: { ready: 'click_rate' }, split: [{ field: 'campaign_kind' }], period: year, chart: { type: 'bar' } },
      },
      {
        name: 'Clic per giorno della settimana',
        width: 6,
        height: 2,
        spec: { source: 'emails', measure: { ready: 'clicked' }, split: [{ field: 'weekday' }], period: year, chart: { type: 'bar' } },
      },
      { name: 'Clic per ora dell’invio', width: 6, height: 2, spec: { source: 'emails', measure: { ready: 'clicked' }, split: [{ field: 'hour' }], period: year, chart: { type: 'bar' } } },
    ],
  },
  {
    key: 'liste',
    name: 'Liste e moduli',
    description: 'Gli iscritti di ogni lista, le iscrizioni e le uscite ogni mese, da dove arrivano, gli invii dei moduli del sito.',
    group: 'email',
    data: { source: 'lists', empty: 'Crea una lista e iscrivi le prime persone per vedere questi numeri.' },
    focus: { lista: { label: 'lista', fields: { lists: 'list' } }, modulo: { label: 'modulo', fields: { forms: 'form' } } },
    tiles: [
      {
        name: 'Iscritte ora per lista',
        width: 6,
        height: 2,
        spec: { source: 'lists', measure: { ready: 'subscribed' }, split: [{ field: 'list' }], chart: { type: 'bar', horizontal: true } },
      },
      {
        name: 'Iscrizioni ogni mese',
        width: 6,
        height: 2,
        spec: { source: 'lists', measure: { op: 'count' }, split: [{ field: 'subscribed_at', grain: 'month' }], period: year, chart: { type: 'line' } },
      },
      {
        name: 'Disiscrizioni dalle email ogni mese',
        width: 6,
        height: 2,
        needs: 'campaigns',
        spec: { source: 'emails', measure: { ready: 'unsubscribed' }, split: [{ field: 'sent_at', grain: 'month' }], period: year, chart: { type: 'bar' } },
      },
      {
        name: 'Da dove arrivano gli iscritti',
        width: 6,
        height: 2,
        spec: { source: 'lists', measure: { op: 'count' }, split: [{ field: 'origin' }], period: year, chart: { type: 'pie', donut: true } },
      },
      {
        name: 'Invii dei moduli ogni mese',
        width: 6,
        height: 2,
        spec: { source: 'forms', measure: { op: 'count' }, split: [{ field: 'submitted_at', grain: 'month' }], period: year, chart: { type: 'bar' } },
      },
      {
        name: 'Landing page: visite e invii',
        width: 6,
        height: 2,
        spec: { source: 'pages', measure: { ready: 'rate' }, split: [{ field: 'page' }], period: year, chart: { type: 'bar', horizontal: true } },
      },
      {
        name: 'Persone nuove dai moduli, per modulo',
        width: 6,
        height: 2,
        spec: { source: 'forms', measure: { ready: 'new_people' }, split: [{ field: 'form' }], period: year, chart: { type: 'bar', horizontal: true } },
      },
    ],
  },
  {
    key: 'eventi',
    name: 'Eventi',
    description: 'Invitati, iscritti e presenti per evento, la presenza nel tempo, le persone nuove portate dagli eventi.',
    group: 'eventi',
    data: { source: 'events', empty: 'Crea il primo evento e aggiungi le persone per vedere questi numeri.' },
    focus: { evento: { label: 'evento', fields: { events: 'event' } } },
    tiles: [
      { name: 'Presenti', width: 6, height: 1, spec: { source: 'events', measure: { ready: 'present' }, split: [], period: year, chart: { type: 'number' } } },
      {
        name: 'Persone nuove dagli eventi',
        width: 6,
        height: 1,
        spec: { source: 'events', measure: { ready: 'new_people' }, split: [], period: year, chart: { type: 'number' } },
      },
      {
        name: 'Invitate, iscritte e presenti per evento',
        width: 12,
        height: 2,
        spec: { source: 'events', measure: { op: 'count' }, split: [{ field: 'event' }, { field: 'status' }], period: year, chart: { type: 'bar', stacked: true } },
      },
      {
        name: 'Presenza per evento',
        width: 6,
        height: 2,
        spec: { source: 'events', measure: { ready: 'presence_rate' }, split: [{ field: 'event' }], period: year, chart: { type: 'bar', horizontal: true } },
      },
      {
        name: 'Presenza nel tempo',
        width: 6,
        height: 2,
        spec: { source: 'events', measure: { ready: 'presence_rate' }, split: [{ field: 'event_on', grain: 'month' }], period: year, chart: { type: 'line' } },
      },
    ],
  },
  {
    key: 'seo',
    name: 'Analisi SEO',
    description: 'Come stanno i siti seguiti: il punteggio medio nel tempo, i problemi più comuni, quali siti sono peggiorati e quali aziende hanno un sito debole.',
    group: 'clienti',
    data: { source: 'seo', empty: 'Analizza il primo sito da “Analisi SEO” per vedere questi numeri.' },
    tiles: [
      {
        name: 'Punteggio medio dei siti',
        width: 3,
        height: 1,
        spec: { source: 'seo', measure: { ready: 'avg_score' }, split: [], only: { field: 'latest', values: ['true'] }, period: always, chart: { type: 'number' } },
      },
      { name: 'Siti analizzati', width: 3, height: 1, spec: { source: 'seo', measure: { ready: 'sites' }, split: [], period: always, chart: { type: 'number' } } },
      { name: 'Siti sotto 50', width: 3, height: 1, spec: { source: 'seo', measure: { ready: 'low' }, split: [], period: always, chart: { type: 'number' } } },
      { name: 'Siti peggiorati nel mese', width: 3, height: 1, spec: { source: 'seo', measure: { ready: 'worse' }, split: [], period: month, chart: { type: 'number' } } },
      {
        name: 'Punteggio medio ogni mese',
        width: 6,
        height: 2,
        spec: { source: 'seo', measure: { ready: 'avg_score' }, split: [{ field: 'finished_at', grain: 'month' }], period: year, chart: { type: 'line' } },
      },
      {
        name: 'I problemi più comuni',
        width: 6,
        height: 2,
        spec: {
          source: 'seo',
          measure: { ready: 'sites' },
          split: [{ field: 'problem' }],
          only: { field: 'latest', values: ['true'] },
          top: 10,
          period: always,
          chart: { type: 'bar', horizontal: true },
        },
      },
      {
        name: 'Aziende con il sito più debole',
        width: 12,
        height: 2,
        spec: {
          source: 'seo',
          measure: { op: 'min', field: 'score' },
          split: [{ field: 'company' }],
          only: { field: 'latest', values: ['true'] },
          top: 10,
          period: always,
          chart: { type: 'table' },
        },
      },
    ],
  },
  {
    key: 'social',
    name: 'Social',
    description: 'I post del mese per canale e per stato, quanti escono in orario, le visite che portano alle landing page e i numeri scritti a mano.',
    group: 'email',
    data: { source: 'social', empty: 'Programma il primo post da “Social” per vedere questi numeri.' },
    tiles: [
      { name: 'Post del mese', width: 3, height: 1, spec: { source: 'social', measure: { ready: 'posts' }, split: [], period: month, chart: { type: 'number' } } },
      { name: 'Pubblicati', width: 3, height: 1, spec: { source: 'social', measure: { ready: 'published' }, split: [], period: month, chart: { type: 'number' } } },
      { name: 'Pubblicati in orario', width: 3, height: 1, spec: { source: 'social', measure: { ready: 'on_time_rate' }, split: [], period: month, chart: { type: 'number' } } },
      { name: 'Visite dai post', width: 3, height: 1, spec: { source: 'social', measure: { ready: 'visits' }, split: [], period: month, chart: { type: 'number' } } },
      {
        name: 'Post per canale e stato',
        width: 6,
        height: 2,
        spec: { source: 'social', measure: { op: 'count' }, split: [{ field: 'channel' }, { field: 'state' }], period: month, chart: { type: 'bar', stacked: true } },
      },
      {
        name: 'Visite dai post per canale',
        width: 6,
        height: 2,
        spec: { source: 'social', measure: { ready: 'visits' }, split: [{ field: 'channel' }], period: year, chart: { type: 'bar', horizontal: true } },
      },
      {
        name: 'Post ogni mese',
        width: 6,
        height: 2,
        spec: { source: 'social', measure: { ready: 'posts' }, split: [{ field: 'scheduled_at', grain: 'month' }], period: year, chart: { type: 'line' } },
      },
      {
        name: 'I post con più visite',
        width: 6,
        height: 2,
        spec: { source: 'social', measure: { ready: 'visits' }, split: [{ field: 'post' }], top: 10, period: year, chart: { type: 'table' } },
      },
    ],
  },
  {
    key: 'fasi',
    name: 'Fasi del lead',
    description: 'Quante persone ci sono in ogni fase, quante passano da una all’altra e in quanto tempo, chi è fermo da troppo.',
    group: 'clienti',
    data: { source: 'contacts', empty: 'Aggiungi o importa i tuoi contatti per vedere questi numeri.' },
    tiles: [
      {
        name: 'Clienti su persone entrate',
        width: 6,
        height: 1,
        spec: { source: 'stages', measure: { ready: 'customer_rate' }, split: [], period: year, chart: { type: 'number' } },
      },
      { name: 'Diventate clienti', width: 6, height: 1, spec: { source: 'stages', measure: { ready: 'new_customers' }, split: [], period: year, chart: { type: 'number' } } },
      { name: 'Persone per fase oggi', width: 6, height: 2, spec: { source: 'contacts', measure: { op: 'count' }, split: [{ field: 'stage' }], chart: { type: 'bar' } } },
      {
        name: 'Il percorso tra le fasi',
        width: 6,
        height: 2,
        spec: { source: 'stages', measure: { ready: 'people' }, split: [{ field: 'move' }], top: 15, period: year, chart: { type: 'bar', horizontal: true } },
      },
      {
        name: 'Tempo tipico prima del passaggio (giorni)',
        width: 6,
        height: 2,
        spec: { source: 'stages', measure: { ready: 'typical_days' }, split: [{ field: 'move' }], top: 15, period: year, chart: { type: 'bar', horizontal: true } },
      },
      {
        name: 'Diventate clienti ogni mese',
        width: 6,
        height: 2,
        spec: { source: 'stages', measure: { ready: 'new_customers' }, split: [{ field: 'moved_at', grain: 'month' }], period: year, chart: { type: 'line' } },
      },
      {
        name: 'Da quanto sono nella fase (giorni)',
        width: 12,
        height: 2,
        spec: { source: 'contacts', measure: { op: 'count' }, split: [{ field: 'stage' }, { field: 'stage_days', bands: [30, 90] }], chart: { type: 'bar', stacked: true } },
      },
    ],
  },
  {
    key: 'attivita',
    name: 'Attività del team',
    description: 'Cosa c’è da fare e cosa è in ritardo per ogni persona del team, quante attività si chiudono e se in tempo.',
    group: 'team',
    data: { source: 'tasks', empty: 'Crea la prima attività per vedere questi numeri.' },
    tiles: [
      { name: 'Da fare', width: 3, height: 1, spec: { source: 'tasks', measure: { ready: 'open' }, split: [], period: always, chart: { type: 'number' } } },
      { name: 'In ritardo', width: 3, height: 1, spec: { source: 'tasks', measure: { ready: 'late' }, split: [], period: always, chart: { type: 'number' } } },
      { name: 'Fatte in tempo', width: 3, height: 1, spec: { source: 'tasks', measure: { ready: 'on_time_rate' }, split: [], period: quarter, chart: { type: 'number' } } },
      {
        name: 'Giorni medi per farle',
        width: 3,
        height: 1,
        spec: { source: 'tasks', measure: { ready: 'avg_days_to_done' }, split: [], period: quarter, chart: { type: 'number' } },
      },
      {
        name: 'Da fare per persona, in ritardo o no',
        width: 6,
        height: 2,
        spec: { source: 'tasks', measure: { ready: 'open' }, split: [{ field: 'assignee' }, { field: 'late' }], period: always, chart: { type: 'bar', stacked: true, horizontal: true } },
      },
      {
        name: 'Fatte ogni settimana',
        width: 6,
        height: 2,
        spec: { source: 'tasks', measure: { ready: 'done' }, split: [{ field: 'done_at', grain: 'week' }], period: quarter, chart: { type: 'line' } },
      },
      {
        name: 'Fatte in tempo per persona',
        width: 6,
        height: 2,
        spec: { source: 'tasks', measure: { ready: 'on_time_rate' }, split: [{ field: 'assignee' }], period: quarter, chart: { type: 'bar', horizontal: true } },
      },
      { name: 'Da fare per priorità', width: 6, height: 2, spec: { source: 'tasks', measure: { ready: 'open' }, split: [{ field: 'priority' }], period: always, chart: { type: 'pie' } } },
    ],
  },
]

/** The tiles of a template that the account has on and the role can see; a template with none left is not offered. */
export function templateTiles(t: DashboardTemplate, ctx: { role: RoleGrant; modules: Partial<Modules>; catalog?: SourceSpec[] }): TemplateTile[] {
  return t.tiles.filter(tile => (!tile.needs || ctx.modules[tile.needs] !== false) && validateSpec(tile.spec, ctx).ok)
}

/** The template kept to one thing ("Vedi i numeri" of an event, a campaign…): only the tiles about it, each with `only`. Null when the template has no such focus. */
export function focusTiles(tiles: TemplateTile[], t: DashboardTemplate, param: string, value: string): TemplateTile[] | null {
  const focus = t.focus && Object.hasOwn(t.focus, param) ? t.focus[param] : undefined
  if (!focus || !value.trim() || value.length > 200) return null
  value = value.trim()
  return tiles.flatMap(tile => {
    const field = focus.fields[tile.spec.source]
    return field ? [{ ...tile, spec: { ...tile.spec, only: { field, values: [value] } } }] : []
  })
}

/** The first focus asked in the URL parameters of the template, if any. */
export function askedFocus(t: DashboardTemplate, params: Record<string, string | string[] | undefined>): { param: string; label: string; value: string } | null {
  for (const [param, f] of Object.entries(t.focus ?? {})) {
    const v = params[param]
    const value = Array.isArray(v) ? v[0] : v
    if (value && value.trim() && value.length <= 200) return { param, label: f.label, value: value.trim() }
  }
  return null
}
