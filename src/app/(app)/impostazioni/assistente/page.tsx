import Link from 'next/link'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { getAiSettingsFor, TONE_EXAMPLES, TONE_MAX } from '@/features/ai/settings'
import { assistantStateFor } from '@/features/ai/state'
import { getAppContext } from '@/lib/context'
import { currentServiceCtx } from '@/lib/service-ctx'
import { notFound } from 'next/navigation'
import { AiSettingsForm } from './settings-form'

export const metadata = { title: 'Assistente IA' }

const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' }).replace(/^1 /, '1° ')

/** Impostazioni → Assistente IA (plan tappa 9, Task 4): on or off for the account, tone of the business, credits. */
export default async function AssistantSettingsPage() {
  const ctx = await getAppContext()
  if (!ctx.role.owner) notFound()
  const sctx = await currentServiceCtx()
  const [settings, state] = await Promise.all([getAiSettingsFor(sctx), assistantStateFor(sctx)])
  const { room } = state
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/impostazioni', label: 'Impostazioni' }}
        title="Assistente IA"
        description="Ti aiuta a scrivere email, sistemare i dati, creare report e trovare gruppi di clienti. Propone sempre un’anteprima: decidi tu cosa salvare."
        help="/guida/assistente"
      />
      {!state.available && (
        <Panel>
          <p className="text-sm">L’assistente non è ancora acceso su questo CRM. Le impostazioni restano pronte per quando lo sarà.</p>
        </Panel>
      )}
      {state.available && !state.inPlan && (
        <Panel>
          <p className="text-sm">
            L’assistente IA è nel piano Pro.{' '}
            <Link href="/impostazioni/abbonamento" className="text-primary underline underline-offset-4">
              Apri l’abbonamento
            </Link>
          </p>
        </Panel>
      )}
      {state.inPlan && (
        <Panel title="Crediti IA di questo mese">
          <p className="text-sm">
            {room.limit === null
              ? `Hai usato ${room.used} crediti, senza limite.`
              : `Hai usato ${room.used} crediti su ${room.limit}: ne restano ${room.left}. Tornano il ${day(room.renewsOn)}.`}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Una bozza di email o un report usano 1 credito, i gruppi proposti 3, un elenco da sistemare 1 ogni 50 righe. Le domande all’aiuto non usano crediti.
          </p>
        </Panel>
      )}
      <AiSettingsForm initial={{ enabled: settings.enabled !== false, tone: settings.tone ?? '' }} examples={[...TONE_EXAMPLES]} max={TONE_MAX} />
    </div>
  )
}
