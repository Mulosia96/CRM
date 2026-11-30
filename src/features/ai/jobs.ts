import type { Modules } from '@/db/schema'
import { can, type RoleGrant } from '@/features/members/permissions'

// The jobs the assistant panel offers (plan tappa 9, Task 4): only those the role can do, each where it happens.

export type AssistantJob = { key: string; title: string; text: string; href: string; paths: string[] }

export function assistantJobs(role: RoleGrant, modules: Modules): AssistantJob[] {
  const jobs: AssistantJob[] = []
  if (modules.campaigns && can(role, 'campaigns', 'edit'))
    jobs.push({ key: 'email', title: 'Scrivi una campagna', text: 'Una bozza nel tono della tua attività, da modificare nell’editor.', href: '/campagne/nuova', paths: ['/campagne'] })
  if (can(role, 'contacts', 'edit')) {
    jobs.push({ key: 'tidy', title: 'Sistema un elenco', text: 'Incolla un elenco disordinato: diventa contatti da controllare e importare.', href: '/contatti/sistema', paths: ['/contatti', '/importa'] })
    jobs.push({ key: 'card', title: 'Leggi un biglietto da visita', text: 'Una foto del biglietto compila la scheda della persona.', href: '/contatti/biglietto', paths: ['/contatti', '/eventi'] })
  }
  if (can(role, 'contacts', 'edit')) {
    jobs.push({ key: 'fill', title: 'Completa e uniforma i contatti', text: 'Scegli i contatti nell’elenco, poi “Fatti aiutare”: telefoni, province, maiuscole.', href: '/contatti', paths: ['/contatti'] })
    jobs.push({ key: 'duplicates', title: 'Trova i doppioni', text: 'Le persone che sembrano la stessa, con il perché.', href: '/contatti/doppioni', paths: ['/contatti'] })
  }
  if (can(role, 'segments', 'edit'))
    jobs.push({ key: 'segments', title: 'Proponi dei gruppi', text: 'Gruppi di clienti utili, con quante persone ci sono e perché.', href: '/segmenti/proposte', paths: ['/segmenti'] })
  return jobs
}
