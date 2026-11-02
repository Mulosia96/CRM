import type { Modules } from '@/db/schema'
import { can, type Action, type Area, type RoleGrant } from '@/features/members/permissions'

export type AppAction = {
  id: string
  label: string
  keywords: string[]
  href: string
  module?: keyof Modules
  /** Part and action the role needs; `owner` = only the Titolare. */
  permission?: [Area, Action]
  owner?: boolean
}

/** Actions reachable from the search bar. Later stages add theirs (with `module`). */
export const APP_ACTIONS: AppAction[] = [
  { id: 'new-contact', label: 'Nuovo contatto', keywords: ['aggiungi', 'persona', 'cliente', 'crea'], href: '/contatti/nuovo' },
  { id: 'new-company', label: 'Nuova azienda', keywords: ['aggiungi', 'società', 'ditta', 'crea'], href: '/aziende/nuova' },
  { id: 'import', label: 'Importa contatti o aziende', keywords: ['import', 'excel', 'csv', 'carica'], href: '/importa' },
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
  { id: 'new-segment', label: 'Nuovo segmento', keywords: ['gruppo', 'lista', 'filtro'], href: '/segmenti' },
  { id: 'trash', label: 'Cestino', keywords: ['eliminati', 'recupera', 'ripristina', 'annulla'], href: '/cestino' },
  { id: 'settings-modules', label: 'Parti del CRM', keywords: ['impostazioni', 'moduli', 'attiva', 'disattiva'], href: '/impostazioni/parti' },
  { id: 'settings-users', label: 'Utenti e collaboratori', keywords: ['impostazioni', 'invita', 'ruoli', 'dipendenti'], href: '/impostazioni/utenti' },
  { id: 'settings-fields', label: 'Campi personalizzati', keywords: ['impostazioni', 'campo', 'informazioni'], href: '/impostazioni/campi' },
  { id: 'settings-tags', label: 'Etichette', keywords: ['impostazioni', 'tag', 'categorie', 'classificazioni'], href: '/impostazioni/etichette' },
  {
    id: 'audit',
    label: 'Registro delle attività',
    keywords: ['impostazioni', 'log', 'storico', 'chi ha fatto'],
    href: '/impostazioni/registro',
    permission: ['settings', 'edit'],
  },
]

/** Lowercase, without accents: "Città" → "citta". */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

/** Actions whose label or keywords contain every word typed, hiding parts switched off and actions the role cannot use. */
export function matchActions(q: string, modules: Modules, role: RoleGrant, actions: AppAction[] = APP_ACTIONS): AppAction[] {
  const words = fold(q).split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  return actions
    .filter(a => (!a.module || modules[a.module]) && (!a.permission || can(role, ...a.permission)) && (!a.owner || role.owner))
    .filter(a => {
      const haystack = fold([a.label, ...a.keywords].join(' '))
      return words.every(w => haystack.includes(w))
    })
    .slice(0, 5)
}
