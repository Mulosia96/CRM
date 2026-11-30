import Link from 'next/link'
import {
  Building2,
  CalendarHeart,
  CreditCard,
  Download,
  FileText,
  Gift,
  Globe,
  Handshake,
  History,
  LayoutGrid,
  ListPlus,
  Mail,
  ShieldCheck,
  Sparkles,
  Tag,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { PageHeader } from '@/components/layout/page-header'
import { can, type Action, type Area } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'

export const metadata = { title: 'Impostazioni' }

type Section = {
  href: string
  title: string
  text: string
  icon: LucideIcon
  module?: 'loyalty' | 'campaigns' | 'events' | 'sales'
  need?: [Area, Action] | 'owner'
}

/** Settings grouped by topic (design 2026-11-02, Studio); each person sees only what their role allows. */
const GROUPS: { title: string; sections: Section[] }[] = [
  {
    title: 'La tua attività',
    sections: [
      {
        href: '/impostazioni/parti',
        title: 'Parti del CRM',
        text: 'Accendi o spegni fedeltà, ordini, trattative, campagne ed eventi.',
        icon: LayoutGrid,
        need: ['settings', 'view'],
      },
      {
        href: '/impostazioni/campi',
        title: 'Campi personalizzati',
        text: 'Aggiungi le informazioni che servono al tuo lavoro.',
        icon: ListPlus,
        need: ['settings', 'view'],
      },
      {
        href: '/impostazioni/etichette',
        title: 'Etichette',
        text: 'Le etichette colorate per classificare clienti e aziende.',
        icon: Tag,
        need: ['settings', 'view'],
      },
      {
        href: '/impostazioni/attivita',
        title: 'Dati dell’attività',
        text: 'Ragione sociale, partita IVA, IBAN e condizioni dei preventivi.',
        icon: Building2,
        module: 'sales',
        need: ['settings', 'view'],
      },
      {
        href: '/impostazioni/vendite',
        title: 'Percorsi di vendita',
        text: 'Le fasi delle trattative, dal primo contatto al sì.',
        icon: Handshake,
        module: 'sales',
        need: ['sales', 'view'],
      },
      {
        href: '/impostazioni/email',
        title: 'Stile delle email',
        text: 'Logo, colore e piè di pagina di ogni email.',
        icon: Mail,
        module: 'campaigns',
        need: ['campaigns', 'view'],
      },
      {
        href: '/impostazioni/occasioni',
        title: 'Ricorrenze',
        text: 'Le date della tua attività da ricordare ogni anno, come l’anniversario.',
        icon: CalendarHeart,
        module: 'campaigns',
        need: ['campaigns', 'view'],
      },
    ],
  },
  {
    title: 'Abbonamento',
    sections: [
      {
        href: '/impostazioni/assistente',
        title: 'Assistente IA',
        text: 'Accendi o spegni l’assistente, descrivi il tono della tua attività, vedi i crediti.',
        icon: Sparkles,
        need: 'owner',
      },
      {
        href: '/impostazioni/abbonamento',
        title: 'Abbonamento',
        text: 'Il piano, quanto usi, i pagamenti e le ricevute.',
        icon: CreditCard,
        need: 'owner',
      },
    ],
  },
  {
    title: 'Persone',
    sections: [
      { href: '/impostazioni/utenti', title: 'Utenti', text: 'Invita collaboratori e scegli il loro ruolo.', icon: Users },
      {
        href: '/impostazioni/ruoli',
        title: 'Ruoli e permessi',
        text: 'Cosa può vedere e fare chi lavora con te: ruoli pronti e ruoli tuoi.',
        icon: ShieldCheck,
        need: 'owner',
      },
    ],
  },
  {
    title: 'Fedeltà e siti',
    sections: [
      {
        href: '/impostazioni/fedelta',
        title: 'Regole della fedeltà',
        text: 'Punti per euro, premi, regalo di compleanno e livelli.',
        icon: Gift,
        module: 'loyalty',
        need: ['loyalty_rules', 'view'],
      },
      {
        href: '/impostazioni/moduli',
        title: 'Moduli per il sito',
        text: 'Un modulo di contatto da incollare nel tuo sito: chi lo compila arriva tra i contatti.',
        icon: FileText,
        need: ['sites', 'view'],
      },
      {
        href: '/impostazioni/siti',
        title: 'Siti collegati',
        text: 'Le chiavi con cui i tuoi siti mandano clienti, ordini e punti al CRM.',
        icon: Globe,
        need: ['sites', 'view'],
      },
    ],
  },
  {
    title: 'Dati',
    sections: [
      {
        href: '/impostazioni/registro',
        title: 'Registro delle attività',
        text: 'Chi ha esportato, eliminato o cambiato qualcosa di importante.',
        icon: History,
        need: ['settings', 'edit'],
      },
      {
        href: '/impostazioni/esporta',
        title: 'Esporta tutti i dati',
        text: 'Scarica una copia completa dei dati della tua attività.',
        icon: Download,
        need: ['settings', 'export'],
      },
    ],
  },
]

export default async function SettingsPage() {
  const ctx = await getAppContext()
  const allowed = (s: Section) => (!s.module || ctx.account.modules[s.module]) && (!s.need || (s.need === 'owner' ? ctx.role.owner : can(ctx.role, ...s.need)))
  const groups = GROUPS.map(g => ({ ...g, sections: g.sections.filter(allowed) })).filter(g => g.sections.length > 0)
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-6">
      <PageHeader title="Impostazioni" description={`Come funziona il CRM di ${ctx.account.name}.`} />
      {groups.map(g => (
        <section key={g.title} aria-labelledby={`group-${g.title}`} className="space-y-2">
          <h2 id={`group-${g.title}`} className="text-sm font-medium text-muted-foreground">
            {g.title}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {g.sections.map(s => (
              <li key={s.href}>
                <Link
                  href={s.href}
                  className="flex h-full gap-3 rounded-xl border bg-card p-4 outline-none hover:border-ring focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary" aria-hidden>
                    <s.icon className="size-[18px]" />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-medium">{s.title}</span>
                    <span className="block text-sm text-muted-foreground">{s.text}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
