import { can, type Action, type Area, type RoleGrant } from '@/features/members/permissions'
import type { Modules } from '@/db/schema'

export type { Modules }

export type OnboardingAnswers = {
  businessName: string
  businessType: string
  sellsTo: 'people' | 'companies' | 'both'
  wantsLoyalty: boolean
}

export type NavKey =
  | 'home'
  | 'contacts'
  | 'companies'
  | 'orders'
  | 'products'
  | 'tasks'
  | 'deals'
  | 'reminders'
  | 'campaigns'
  | 'automations'
  | 'lists'
  | 'events'
  | 'loyalty'
  | 'reports'
  | 'segments'
  | 'landing'
  | 'contracts'
  | 'seo'
  | 'social'
  | 'growth'

/** Menu group: the everyday work, or the tools to reach many people (design 2026-11-02 §3.1). */
export type NavGroup = 'main' | 'marketing'

/** `children`: sub-pages shown under the entry when it is open (computer menu only). */
export type NavItem = { key: NavKey; label: string; href: string; group: NavGroup; children?: { label: string; href: string }[] }

/** Parts that can be switched on/off, with the text shown in the settings. */
/** `growth` is not here: it is switched on from Simone's panel only (tappa 17, choice 1A). */
export type BusinessModule = Exclude<keyof Modules, 'growth'>
export const MODULE_INFO: Record<BusinessModule, { label: string; description: string }> = {
  loyalty: { label: 'Fedeltà', description: 'Punti, premi e regalo di compleanno per i clienti abituali.' },
  orders: { label: 'Ordini', description: 'Gli acquisti dei clienti, dal banco o dal sito.' },
  sales: { label: 'Trattative e preventivi', description: 'Le vendite da seguire passo passo e i preventivi in PDF.' },
  campaigns: { label: 'Email e campagne', description: 'Email promozionali ai gruppi di clienti, con i risultati.' },
  events: { label: 'Eventi', description: 'Anniversari, Black Friday, fiere: promozioni con una data.' },
  contracts: { label: 'Contratti', description: 'Manutenzioni, abbonamenti, assistenza: scadenze, rinnovi e disdette con gli avvisi.' },
}

/**
 * Parts whose screens exist. A part enabled in the settings shows in the menu
 * only once it is built; later stages add their keys here.
 */
export const BUILT_MODULES: ReadonlySet<keyof Modules> = new Set<keyof Modules>(['orders', 'loyalty', 'campaigns', 'events', 'sales', 'contracts'])

export function modulesFromOnboarding(a: OnboardingAnswers): Modules {
  return {
    loyalty: a.wantsLoyalty,
    orders: a.wantsLoyalty || a.sellsTo !== 'companies',
    sales: a.sellsTo !== 'people',
    campaigns: true,
    events: true,
    contracts: a.sellsTo !== 'people',
  }
}

const MODULE_NAV: { module: keyof Modules; item: NavItem }[] = [
  { module: 'orders', item: { key: 'orders', label: 'Ordini', href: '/ordini', group: 'main' } },
  { module: 'loyalty', item: { key: 'loyalty', label: 'Fedeltà', href: '/fedelta', group: 'main' } },
  {
    module: 'sales',
    item: {
      key: 'deals',
      label: 'Trattative',
      href: '/trattative',
      group: 'main',
      children: [
        { label: 'Preventivi', href: '/trattative/preventivi' },
      ],
    },
  },
  { module: 'sales', item: { key: 'reminders', label: 'Promemoria', href: '/promemoria', group: 'main' } },
  { module: 'contracts', item: { key: 'contracts', label: 'Contratti', href: '/contratti', group: 'main' } },
  { module: 'campaigns', item: { key: 'campaigns', label: 'Email e campagne', href: '/campagne', group: 'marketing' } },
  { module: 'campaigns', item: { key: 'automations', label: 'Automazioni', href: '/automazioni', group: 'marketing' } },
  { module: 'campaigns', item: { key: 'lists', label: 'Mailing list', href: '/liste', group: 'marketing' } },
  { module: 'events', item: { key: 'events', label: 'Eventi', href: '/eventi', group: 'marketing' } },
]

/** What a role must be able to see for each menu entry (design 2026-11-02 §4.3). */
const NAV_ACCESS: Partial<Record<NavKey, [Area, Action][]>> = {
  contacts: [['contacts', 'view']],
  companies: [['contacts', 'view']],
  orders: [['orders', 'view']],
  products: [['products', 'view']],
  tasks: [['tasks', 'view']],
  deals: [['sales', 'view']],
  loyalty: [
    ['loyalty_desk', 'view'],
    ['loyalty_rules', 'view'],
  ],
  segments: [['segments', 'view']],
  reports: [['reports', 'view']],
  campaigns: [['campaigns', 'view']],
  automations: [['automations', 'view']],
  lists: [['lists', 'view']],
  events: [['campaigns', 'view']],
  landing: [['sites', 'view']],
  contracts: [['sales', 'view']],
  seo: [['seo', 'view']],
  social: [['social', 'view']],
  growth: [['settings', 'edit']],
}

/** Menu entries: built parts that are switched on and that the role may see. Without a role, every part. */
export function navItems(modules: Modules, role?: RoleGrant): NavItem[] {
  const core: NavItem[] = [
    { key: 'home', label: 'Inizio', href: '/inizio', group: 'main' },
    { key: 'contacts', label: 'Contatti', href: '/contatti', group: 'main' },
    { key: 'companies', label: 'Aziende', href: '/aziende', group: 'main' },
  ]
  const optional = MODULE_NAV.filter(m => modules[m.module] && BUILT_MODULES.has(m.module)).map(m => m.item)
  const visible = (i: NavItem) => !role || !NAV_ACCESS[i.key] || NAV_ACCESS[i.key]!.some(([a, x]) => can(role, a, x))
  const all: NavItem[] = [
    ...core,
    ...optional,
    // Prodotti (tappa 10, Task 4): every plan, when there are orders or quotes to put them in.
    ...(['orders', 'sales'] as const).some(m => modules[m] && BUILT_MODULES.has(m))
      ? [{ key: 'products' as const, label: 'Prodotti', href: '/prodotti', group: 'main' as const }]
      : [],
    // Attività del team (tappa 10, Task 5): every plan and every business.
    { key: 'tasks', label: 'Attività', href: '/attivita', group: 'main' },
    { key: 'reports', label: 'Report', href: '/report', group: 'main' },
    { key: 'segments', label: 'Segmenti', href: '/segmenti', group: 'marketing' },
    // Moduli e landing page (tappa 13): every plan (choice 6A).
    { key: 'landing', label: 'Landing page', href: '/landing', group: 'marketing' },
    // Analisi SEO (tappa 15, choice 1A): every plan, in the marketing tools.
    { key: 'seo', label: 'Analisi SEO', href: '/seo', group: 'marketing' },
    // Social (tappa 16, choice 1A): every plan, with the calendar and "Da pubblicare".
    {
      key: 'social',
      label: 'Social',
      href: '/social',
      group: 'marketing',
      children: [{ label: 'Da pubblicare', href: '/social/da-pubblicare' }],
    },
    // Farsi trovare (tappa 17): only where Simone switched it on from the panel.
    ...(modules.growth ? [{ key: 'growth' as const, label: 'Farsi trovare', href: '/farsi-trovare', group: 'marketing' as const }] : []),
  ]
  // Everyday work first, then marketing; inside each group the order above.
  return [...all.filter(i => i.group === 'main'), ...all.filter(i => i.group === 'marketing')].filter(visible)
}
