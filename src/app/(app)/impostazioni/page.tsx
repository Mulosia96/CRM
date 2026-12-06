import Link from 'next/link'
import {
  Building2,
  CreditCard,
  Download,
  Globe,
  History,
  LayoutGrid,
  ListPlus,
  Share2,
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
    title: 'Siti',
    sections: [
      {
        href: '/impostazioni/siti',
        title: 'Siti collegati',
        text: 'Le chiavi con cui i tuoi siti mandano clienti, ordini e punti al CRM.',
        icon: Globe,
        need: ['sites', 'view'],
      },
      {
        href: '/impostazioni/social',
        title: 'Social',
        text: 'I canali che il CRM potrà collegare per pubblicare da solo, e cosa serve.',
        icon: Share2,
        need: ['social', 'view'],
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
