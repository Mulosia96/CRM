import type { Modules, ThemeChoice } from '@/db/schema'
import { can, type Action, type Area, type RoleGrant } from '@/features/members/permissions'

export type AppAction = {
  id: string
  label: string
  keywords: string[]
  /** Page the action opens; actions with `theme` change the theme instead. */
  href?: string
  theme?: ThemeChoice
  module?: keyof Modules
  /** Part and action the role needs (the same the page asks for); `owner` = only the Titolare. */
  permission?: [Area, Action]
  owner?: boolean
  /** Only while the assistant is shown (plan Pro, key present, switched on): tappa 9. */
  ai?: boolean
}

/** Actions reachable from the search bar. Later stages add theirs (with `module`). */
export const APP_ACTIONS: AppAction[] = [
  {
    id: 'new-contact',
    label: 'Nuovo contatto',
    keywords: ['aggiungi', 'persona', 'cliente', 'crea'],
    href: '/contatti/nuovo',
    permission: ['contacts', 'edit'],
  },
  { id: 'new-company', label: 'Nuova azienda', keywords: ['aggiungi', 'società', 'ditta', 'crea'], href: '/aziende/nuova', permission: ['contacts', 'edit'] },
  {
    id: 'new-order',
    label: 'Nuovo ordine',
    keywords: ['aggiungi', 'vendita', 'scontrino', 'crea'],
    href: '/ordini/nuovo',
    module: 'orders',
    permission: ['orders', 'edit'],
  },
  {
    id: 'new-deal',
    label: 'Nuova trattativa',
    keywords: ['vendita', 'opportunità', 'trattativa', 'cliente', 'crea'],
    href: '/trattative/nuova',
    module: 'sales',
    permission: ['sales', 'edit'],
  },
  {
    id: 'new-quote',
    label: 'Nuovo preventivo',
    keywords: ['offerta', 'preventivo', 'pdf', 'prezzi', 'crea'],
    href: '/trattative/preventivi/nuovo',
    module: 'sales',
    permission: ['sales', 'edit'],
  },
  {
    id: 'new-contract',
    label: 'Nuovo contratto',
    keywords: ['contratto', 'manutenzione', 'abbonamento', 'assistenza', 'rinnovo', 'crea'],
    href: '/contratti/nuovo',
    module: 'contracts',
    permission: ['sales', 'edit'],
  },
  {
    id: 'contracts-calendar',
    label: 'Scadenze dei contratti',
    keywords: ['contratti', 'scadenze', 'rinnovi', 'disdetta', 'calendario'],
    href: '/contratti?vista=calendario',
    module: 'contracts',
    permission: ['sales', 'view'],
  },
  {
    id: 'new-reminder',
    label: 'Nuovo promemoria',
    keywords: ['ricorda', 'richiamare', 'cosa fare', 'scadenza', 'promemoria'],
    href: '/promemoria',
    module: 'sales',
  },
  {
    id: 'catalog',
    label: 'Prodotti e servizi',
    keywords: ['listino', 'prezzi', 'articoli', 'catalogo', 'prodotti', 'servizi'],
    href: '/prodotti',
    permission: ['products', 'view'],
  },
  {
    id: 'new-product',
    label: 'Nuovo prodotto',
    keywords: ['aggiungi', 'articolo', 'servizio', 'prezzo', 'crea'],
    href: '/prodotti/nuovo',
    permission: ['products', 'edit'],
  },
  {
    id: 'price-lists',
    label: 'Listini prezzi',
    keywords: ['listino', 'prezzi', 'rivenditori', 'sconti', 'clienti'],
    href: '/prodotti/listini',
    permission: ['products', 'edit'],
  },
  {
    id: 'tasks',
    label: 'Attività del team',
    keywords: ['cose da fare', 'compiti', 'assegna', 'collega', 'scadenze', 'to do'],
    href: '/attivita',
    permission: ['tasks', 'view'],
  },
  {
    id: 'stages',
    label: 'Fasi del lead',
    keywords: ['percorso', 'lead', 'mql', 'sql', 'cliente', 'fase'],
    href: '/contatti/fasi',
    permission: ['contacts', 'view'],
  },
  {
    id: 'business-data',
    label: 'Dati dell’attività',
    keywords: ['impostazioni', 'partita iva', 'indirizzo', 'iban', 'preventivi', 'intestazione'],
    href: '/impostazioni/attivita',
    permission: ['settings', 'view'],
  },
  {
    id: 'cash-desk',
    label: 'Apri la cassa',
    keywords: ['banco', 'punti', 'tessera', 'premio'],
    href: '/fedelta/cassa',
    module: 'loyalty',
    permission: ['loyalty_desk', 'edit'],
  },
  { id: 'import', label: 'Importa contatti o aziende', keywords: ['import', 'excel', 'csv', 'carica'], href: '/importa', permission: ['contacts', 'edit'] },
  { id: 'export-contacts', label: 'Esporta contatti', keywords: ['excel', 'csv', 'scarica'], href: '/contatti', permission: ['contacts', 'export'] },
  { id: 'export-companies', label: 'Esporta aziende', keywords: ['excel', 'csv', 'scarica'], href: '/aziende', permission: ['contacts', 'export'] },
  {
    id: 'export-segment',
    label: 'Esporta un segmento',
    keywords: ['excel', 'csv', 'scarica', 'gruppo'],
    href: '/segmenti',
    permission: ['segments', 'export'],
  },
  {
    id: 'export-account',
    label: 'Esporta tutti i dati',
    keywords: ['backup', 'copia', 'scarica', 'archivio'],
    href: '/impostazioni/esporta',
    permission: ['settings', 'export'],
  },
  {
    id: 'new-report',
    label: 'Nuovo report',
    keywords: ['grafico', 'analisi', 'numeri', 'statistiche', 'crea'],
    href: '/report/nuovo',
    permission: ['reports', 'edit'],
  },
  {
    id: 'new-dashboard',
    label: 'Nuova dashboard',
    keywords: ['cruscotto', 'grafici', 'report', 'crea'],
    href: '/report?nuova=dashboard',
    permission: ['reports', 'edit'],
  },
  {
    id: 'reports',
    label: 'Report e dashboard',
    keywords: ['grafici', 'analisi', 'numeri', 'statistiche', 'vendite'],
    href: '/report',
    permission: ['reports', 'view'],
  },
  {
    id: 'ready-reports',
    label: 'Report pronti',
    keywords: ['statistiche', 'numeri', 'dashboard', 'modelli', 'fasi', 'eventi', 'attività', 'prodotti', 'email', 'andamento'],
    href: '/report/pronti',
    permission: ['reports', 'view'],
  },
  {
    id: 'new-landing',
    label: 'Nuova landing page',
    keywords: ['pagina', 'promo', 'modulo', 'iscrizione', 'qr code', 'raccolta contatti', 'preventivo'],
    href: '/landing/nuova',
    permission: ['sites', 'edit'],
  },
  {
    id: 'seo-analyze',
    label: 'Analizza un sito',
    keywords: ['seo', 'analisi', 'sito', 'google', 'punteggio', 'velocità', 'link rotti', 'cliente'],
    href: '/seo',
    permission: ['seo', 'edit'],
  },
  {
    id: 'new-social-post',
    label: 'Nuovo post',
    keywords: ['social', 'facebook', 'instagram', 'linkedin', 'tiktok', 'pubblica', 'post', 'foto'],
    href: '/social/nuovo',
    permission: ['social', 'edit'],
  },
  { id: 'social', label: 'Calendario social', keywords: ['social', 'post', 'calendario', 'facebook', 'instagram', 'programmati'], href: '/social', permission: ['social', 'view'] },
  {
    id: 'growth',
    label: 'Farsi trovare',
    keywords: ['clienti', 'nuovi', 'studio', 'mercato', 'passaparola', 'regalo', 'analisi', 'post', 'settimana'],
    href: '/farsi-trovare',
    module: 'growth',
    permission: ['settings', 'edit'],
  },
  {
    id: 'growth-study',
    label: 'Nuovo studio di mercato',
    keywords: ['studio', 'mercato', 'settore', 'zona', 'quante', 'attività', 'senza sito'],
    href: '/farsi-trovare',
    module: 'growth',
    permission: ['settings', 'edit'],
  },
  { id: 'social-due', label: 'Post da pubblicare', keywords: ['social', 'pubblicare', 'copia', 'oggi'], href: '/social/da-pubblicare', permission: ['social', 'view'] },
  { id: 'seo', label: 'Analisi SEO', keywords: ['siti seguiti', 'punteggio', 'google', 'sito'], href: '/seo', permission: ['seo', 'view'] },
  { id: 'landing', label: 'Landing page', keywords: ['pagine', 'visite', 'qr code', 'link'], href: '/landing', permission: ['sites', 'view'] },
  { id: 'new-segment', label: 'Nuovo segmento', keywords: ['gruppo', 'lista', 'filtro', 'punti di partenza'], href: '/segmenti/nuovo', permission: ['segments', 'edit'] },
  { id: 'trash', label: 'Cestino', keywords: ['eliminati', 'recupera', 'ripristina', 'annulla'], href: '/cestino', permission: ['contacts', 'view'] },
  {
    id: 'loyalty-rules',
    label: 'Regole della fedeltà',
    keywords: ['impostazioni', 'punti', 'premi', 'programma', 'bonus'],
    href: '/fedelta/regole',
    module: 'loyalty',
    permission: ['loyalty_rules', 'view'],
  },
  {
    id: 'sites',
    label: 'Siti collegati',
    keywords: ['impostazioni', 'sito', 'chiave', 'web', 'collega'],
    href: '/impostazioni/siti',
    permission: ['sites', 'view'],
  },
  {
    id: 'site-forms',
    label: 'Moduli',
    keywords: ['impostazioni', 'sito', 'form', 'iscrizione', 'newsletter', 'moduli per il sito', 'anti-spam', 'landing'],
    href: '/contatti/moduli',
    permission: ['sites', 'view'],
  },
  {
    id: 'settings-modules',
    label: 'Parti del CRM',
    keywords: ['impostazioni', 'moduli', 'attiva', 'disattiva'],
    href: '/impostazioni/parti',
    permission: ['settings', 'view'],
  },
  { id: 'settings-users', label: 'Utenti', keywords: ['impostazioni', 'invita', 'collaboratori', 'dipendenti'], href: '/impostazioni/utenti', owner: true },
  {
    id: 'settings-roles',
    label: 'Ruoli e permessi',
    keywords: ['impostazioni', 'ruolo', 'autorizzazioni', 'accesso'],
    href: '/impostazioni/ruoli',
    owner: true,
  },
  {
    id: 'settings-fields',
    label: 'Campi personalizzati',
    keywords: ['impostazioni', 'campo', 'informazioni'],
    href: '/impostazioni/campi',
    permission: ['settings', 'view'],
  },
  {
    id: 'settings-tags',
    label: 'Etichette',
    keywords: ['impostazioni', 'tag', 'categorie', 'classificazioni'],
    href: '/impostazioni/etichette',
    permission: ['settings', 'view'],
  },
  {
    id: 'audit',
    label: 'Registro delle attività',
    keywords: ['impostazioni', 'log', 'storico', 'chi ha fatto'],
    href: '/impostazioni/registro',
    permission: ['settings', 'edit'],
  },
  {
    id: 'new-campaign',
    label: 'Nuova campagna',
    keywords: ['email', 'newsletter', 'promozione', 'invia', 'scrivi', 'invito', 'evento', 'auguri'],
    href: '/campagne/nuova',
    module: 'campaigns',
    permission: ['campaigns', 'edit'],
  },
  {
    id: 'new-automation',
    label: 'Nuova automazione',
    keywords: ['automatica', 'sequenza', 'benvenuto', 'compleanno', 'newsletter', 'email da sole'],
    href: '/automazioni/nuova',
    module: 'campaigns',
    permission: ['automations', 'edit'],
  },
  {
    id: 'new-list',
    label: 'Nuova mailing list',
    keywords: ['lista', 'iscritti', 'newsletter', 'email'],
    href: '/liste',
    module: 'campaigns',
    permission: ['lists', 'edit'],
  },
  {
    id: 'new-event',
    label: 'Nuovo evento',
    keywords: ['fiera', 'serata', 'promozione', 'anniversario', 'black friday'],
    href: '/eventi/nuovo',
    module: 'events',
    permission: ['campaigns', 'edit'],
  },
  {
    id: 'occasions',
    label: 'Ricorrenze e occasioni',
    keywords: ['calendario', 'festa', 'natale', 'anniversario', 'black friday', 'date'],
    href: '/eventi/occasioni',
    module: 'events',
    permission: ['campaigns', 'view'],
  },
  {
    id: 'email-style',
    label: 'Stile delle email',
    keywords: ['impostazioni', 'logo', 'colore', 'piè di pagina', 'firma'],
    href: '/campagne/stile',
    module: 'campaigns',
    permission: ['campaigns', 'view'],
  },
  {
    id: 'subscription',
    label: 'Abbonamento',
    keywords: ['piano', 'pagamento', 'fattura', 'ricevute', 'prova', 'disdici', 'carta', 'paypal', 'base', 'pro'],
    href: '/impostazioni/abbonamento',
    owner: true,
  },
  {
    id: 'support',
    label: 'Scrivi all’assistenza',
    keywords: ['aiuto', 'problema', 'errore', 'segnala', 'supporto', 'domanda'],
    href: '/assistenza/nuova',
  },
  {
    id: 'ai-report',
    label: 'Chiedi un report all’assistente',
    keywords: ['ia', 'assistente', 'domanda', 'grafico', 'quanti', 'numeri'],
    href: '/report/nuovo',
    permission: ['reports', 'edit'],
    ai: true,
  },
  {
    id: 'ai-tidy',
    label: 'Sistema un elenco',
    keywords: ['ia', 'assistente', 'incolla', 'whatsapp', 'excel', 'importa', 'contatti'],
    href: '/contatti/sistema',
    permission: ['contacts', 'edit'],
    ai: true,
  },
  {
    id: 'ai-card',
    label: 'Leggi un biglietto da visita',
    keywords: ['ia', 'assistente', 'foto', 'fotografa', 'contatto', 'nuovo'],
    href: '/contatti/biglietto',
    permission: ['contacts', 'edit'],
    ai: true,
  },
  {
    id: 'ai-duplicates',
    label: 'Trova i doppioni',
    keywords: ['ia', 'assistente', 'duplicati', 'uguali', 'unisci', 'contatti'],
    href: '/contatti/doppioni',
    permission: ['contacts', 'edit'],
    ai: true,
  },
  {
    id: 'ai-segments',
    label: 'Proponi dei gruppi di clienti',
    keywords: ['ia', 'assistente', 'segmenti', 'gruppi', 'idee'],
    href: '/segmenti/proposte',
    permission: ['segments', 'edit'],
    ai: true,
  },
  { id: 'ai-settings', label: 'Assistente IA', keywords: ['impostazioni', 'ia', 'intelligenza artificiale', 'tono', 'spegni'], href: '/impostazioni/assistente', owner: true },
  { id: 'help-chat', label: 'Chiedi all’aiuto', keywords: ['aiuto', 'domanda', 'come si fa', 'chat', 'ia'], href: '/aiuto' },
  { id: 'guide', label: 'Guida del CRM', keywords: ['aiuto', 'come si fa', 'istruzioni', 'manuale', 'spiegazioni'], href: '/guida' },
  { id: 'theme-dark', label: 'Tema scuro', keywords: ['aspetto', 'notte', 'colori', 'dark'], theme: 'dark' },
  { id: 'theme-light', label: 'Tema chiaro', keywords: ['aspetto', 'giorno', 'colori', 'light'], theme: 'light' },
]

/** Lowercase, without accents: "Città" → "citta". */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

/** Actions whose label or keywords contain every word typed, hiding parts switched off and actions the role cannot use. */
export function matchActions(q: string, modules: Modules, role: RoleGrant, actions: AppAction[] = APP_ACTIONS, aiOn = false): AppAction[] {
  const words = fold(q).split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  return actions
    .filter(a => (!a.module || modules[a.module]) && (!a.permission || can(role, ...a.permission)) && (!a.owner || role.owner) && (!a.ai || aiOn))
    .filter(a => {
      const haystack = fold([a.label, ...a.keywords].join(' '))
      return words.every(w => haystack.includes(w))
    })
    .slice(0, 5)
}
