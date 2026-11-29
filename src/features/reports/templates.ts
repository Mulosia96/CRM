import type { Modules } from '@/db/schema'
import type { RoleGrant } from '@/features/members/permissions'
import { validateSpec, type ReportSpec } from './spec'
import type { SourceSpec } from './catalog'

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
export type DashboardTemplate = { key: string; name: string; description: string; tiles: TemplateTile[] }

const year = { preset: '12m' } as const
const month = { preset: '30g' } as const
const quarter = { preset: '90g' } as const

const always = { preset: 'tutto' } as const

export const DASHBOARD_TEMPLATES: DashboardTemplate[] = [
  {
    key: 'trattative',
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
    key: 'vendite',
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
    key: 'fedelta',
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
]

/** The tiles of a template that the account has on and the role can see; a template with none left is not offered. */
export function templateTiles(t: DashboardTemplate, ctx: { role: RoleGrant; modules: Partial<Modules>; catalog?: SourceSpec[] }): TemplateTile[] {
  return t.tiles.filter(tile => (!tile.needs || ctx.modules[tile.needs] !== false) && validateSpec(tile.spec, ctx).ok)
}
