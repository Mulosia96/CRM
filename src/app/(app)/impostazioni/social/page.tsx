import Link from 'next/link'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { channelLabel } from '@/features/social/channels'
import { FUTURE_CHANNELS } from '@/features/social/publisher'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'

export const metadata = { title: 'Social' }

/**
 * Impostazioni → Social (tappa 16, Task 6, choice 8A): the channels that step 2 will connect, switched off, with
 * what each one needs. Nothing here connects to any social network yet.
 */
export default async function SocialSettingsPage() {
  const ctx = await getAppContext()
  guard(ctx, 'social')
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader back={{ href: '/impostazioni', label: 'Impostazioni' }} title="Social" help="/guida/social" />
      <Panel title="Come funziona oggi">
        <p className="text-sm">
          Il CRM prepara i post, ti avvisa quando è ora e tiene il conto di cosa hai pubblicato: la pubblicazione la fai tu, con il testo copiato e le foto
          scaricate da{' '}
          <Link href="/social/da-pubblicare" className="underline">
            Da pubblicare
          </Link>
          . Non serve collegare nessun account e il CRM non chiede nessuna password dei social.
        </p>
      </Panel>
      <Panel title="Pubblicazione diretta: in arrivo">
        <p className="mb-3 text-sm text-muted-foreground">
          Quando il CRM sarà online con il suo indirizzo, potrà pubblicare da solo all’ora giusta. Per ogni canale serve un permesso del social:
        </p>
        <ul className="divide-y">
          {FUTURE_CHANNELS.map(c => (
            <li key={c.channel} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{channelLabel(c.channel)}</p>
                <p className="text-sm text-muted-foreground">{c.needs}</p>
              </div>
              <span className="rounded-full border bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">Non collegato</span>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  )
}
