import { can, type Action, type Area } from '@/features/members/permissions'
import Link from 'next/link'
import { getAppContext } from '@/lib/context'

export const metadata = { title: 'Impostazioni' }

const SECTIONS: { href: string; title: string; text: string; module?: 'loyalty'; need?: [Area, Action] | 'owner' }[] = [
  {
    href: '/impostazioni/parti',
    title: 'Parti del CRM',
    text: 'Accendi o spegni fedeltà, ordini, trattative, campagne ed eventi.',
    need: ['settings', 'view'],
  },
  { href: '/impostazioni/utenti', title: 'Utenti', text: 'Invita collaboratori e scegli il loro ruolo.' },
  { href: '/impostazioni/ruoli', title: 'Ruoli e permessi', text: 'Cosa può vedere e fare chi lavora con te: ruoli pronti e ruoli tuoi.', need: 'owner' },
  { href: '/impostazioni/campi', title: 'Campi personalizzati', text: 'Aggiungi le informazioni che servono al tuo lavoro.', need: ['settings', 'view'] },
  { href: '/impostazioni/etichette', title: 'Etichette', text: 'Le etichette colorate per classificare clienti e aziende.', need: ['settings', 'view'] },
  {
    href: '/impostazioni/fedelta',
    title: 'Fedeltà',
    text: 'Punti per euro, premi, regalo di compleanno e livelli.',
    module: 'loyalty',
    need: ['loyalty_rules', 'view'],
  },
  {
    href: '/impostazioni/moduli',
    title: 'Moduli per il sito',
    text: 'Un modulo di contatto da incollare nel tuo sito: chi lo compila arriva tra i contatti.',
    need: ['sites', 'view'],
  },
  {
    href: '/impostazioni/siti',
    title: 'Siti collegati',
    text: 'Le chiavi con cui i tuoi siti mandano clienti, ordini e punti al CRM.',
    need: ['sites', 'view'],
  },
  {
    href: '/impostazioni/registro',
    title: 'Registro delle attività',
    text: 'Chi ha esportato, eliminato o cambiato qualcosa di importante.',
    need: ['settings', 'edit'],
  },
  {
    href: '/impostazioni/esporta',
    title: 'Esporta tutti i dati',
    text: 'Scarica una copia completa dei dati della tua attività.',
    need: ['settings', 'export'],
  },
]

export default async function SettingsPage() {
  const ctx = await getAppContext()
  const sections = SECTIONS.filter(
    s => (!s.module || ctx.account.modules[s.module]) && (!s.need || (s.need === 'owner' ? ctx.role.owner : can(ctx.role, ...s.need))),
  )
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-2xl font-semibold">Impostazioni</h1>
      <ul className="grid gap-3">
        {sections.map(s => (
          <li key={s.href}>
            <Link href={s.href} className="block rounded-md border p-4 hover:bg-accent">
              <span className="block font-medium">{s.title}</span>
              <span className="block text-sm text-muted-foreground">{s.text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
