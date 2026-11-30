import type { LegalDocKey } from '@/db/schema'

/** The legal pages of the CRM, from the drafts in docs/legale (plan tappa 8, Task 2). */
export const LEGAL_PAGES = {
  terms: { file: 'condizioni-servizio.md', path: '/condizioni', title: 'Condizioni del servizio' },
  dpa: { file: 'accordo-responsabile-art28.md', path: '/accordo-dati', title: 'Accordo per il trattamento dei dati' },
  privacy: { file: 'informativa-privacy-crm.md', path: '/privacy', title: 'Informativa privacy' },
  suppliers: { file: 'sub-responsabili.md', path: '/fornitori', title: 'Fornitori che trattano i dati' },
} as const

export type LegalPageKey = keyof typeof LEGAL_PAGES

/**
 * The versions the owner must have accepted. When a document changes in a way that matters, its version goes up
 * here and in the file ("Versione N"): every owner accepts it again at the next visit.
 */
export const LEGAL_VERSIONS: Record<LegalDocKey, string> = { terms: '1', dpa: '2' }

/** What changed in the last version, shown when the owner has to accept again. */
export const LEGAL_CHANGES: Record<LegalDocKey, string | null> = { terms: null, dpa: 'Aggiunto l’assistente IA: quali dati riceve per ogni compito e come spegnerlo.' }

/** Links between the documents (`altro.md`) become the pages of the CRM. */
export function legalLink(href: string): string {
  const page = Object.values(LEGAL_PAGES).find(p => p.file === href)
  return page ? page.path : href
}
