import { notFound, redirect } from 'next/navigation'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { withUserDb } from '@/db/client'
import { activationSummaryFor, type Excluded } from '@/features/automations/activate'
import { describeTrigger } from '@/features/automations/describe'
import { LIMITS, type Trigger } from '@/features/automations/schema'
import { getAutomation } from '@/features/automations/service'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { currentServiceCtx } from '@/lib/service-ctx'
import { ActivateButton } from './activate-button'

export const metadata = { title: 'Accendi l’automazione' }

const UUID = /^[0-9a-f-]{36}$/i
const people = (n: number) => (n === 1 ? '1 persona' : `${n.toLocaleString('it-IT')} persone`)
const REASONS: [keyof Excluded, string][] = [
  ['noConsent', 'senza consenso alle email'],
  ['unsubscribed', 'si è disiscritta dalla lista'],
  ['noEmail', 'senza indirizzo email'],
  ['blocked', 'indirizzo bloccato perché un’email è rimbalzata'],
  ['inTrash', 'nel cestino'],
  ['already', 'già dentro o già entrata (le regole del rientro)'],
]

/** The summary before switching on (design §6.5): who enters, who is left out and why, the advice, the emails a month. */
export default async function ActivatePage({ params }: PageProps<'/automazioni/[id]/accendi'>) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const ctx = await getAppContext()
  guard(ctx, 'automations', 'send')
  const found = await withUserDb(ctx.userId, tx => getAutomation(tx, ctx.account.id, id))
  if (!found) notFound()
  const a = found.automation
  if (a.status === 'active' || a.status === 'paused') redirect(`/automazioni/${id}`)
  const s = await activationSummaryFor(await currentServiceCtx(), id)
  if (!s.ok) throw new Error(s.error)
  const sum = s.data
  const excludedLines = REASONS.filter(([k]) => sum.excluded[k] > 0).map(
    ([k, label]) => `${sum.excluded[k]} ${sum.excluded[k] === 1 ? 'esclusa' : 'escluse'}: ${label}`,
  )
  const full = sum.activeCount >= LIMITS.activePerAccount
  const newsletter = a.kind === 'newsletter'
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader back={{ href: `/automazioni/${id}`, label: 'Torna allo schema' }} title="Prima di accenderla" description={a.name} />
      <Panel className="space-y-3">
        <p className="text-sm text-muted-foreground">{describeTrigger(a.trigger as Trigger)}</p>
        <p className="text-lg font-semibold">
          {sum.today === null
            ? 'Oggi non entra nessuno: entreranno le persone da adesso in poi.'
            : newsletter
              ? `Ogni uscita andrebbe oggi a ${people(sum.today)}.`
              : `Oggi entrerebbero ${people(sum.today)}.`}
        </p>
        {excludedLines.length > 0 && (
          <ul className="list-disc pl-5 text-sm">
            {excludedLines.map(l => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        )}
        {sum.overAdvice > 0 && (
          <p role="status" className="rounded-lg border border-warning/60 bg-warning/10 p-3 text-sm">
            {sum.overAdvice === 1 ? '1 persona ha' : `${sum.overAdvice} persone hanno`} già ricevuto {sum.weeklyAdvice} email questa settimana: con questa
            {sum.overAdvice === 1 ? ' ne riceve' : ' ne ricevono'} di più. Il consiglio è non superare {sum.weeklyAdvice}, ma puoi accenderla lo stesso.
          </p>
        )}
        <p className="text-sm">
          {sum.monthlyEmails === null
            ? 'Quante email partiranno al mese dipende da quante persone faranno scattare la partenza.'
            : `Stima: circa ${sum.monthlyEmails.toLocaleString('it-IT')} email al mese, guardando gli ultimi 90 giorni.`}
        </p>
        <p className="text-sm text-muted-foreground">
          Le email partono solo a chi ha dato il consenso, tra le 8 e le 21 (o nella fascia scelta nelle impostazioni). Puoi metterla in pausa o spegnerla
          quando vuoi.
        </p>
      </Panel>
      {sum.errors.length > 0 ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          <p className="font-medium">Prima di accenderla sistema:</p>
          <ul className="list-disc pl-5">
            {sum.errors.map(e => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      ) : full ? (
        <p role="alert" className="text-sm text-destructive">
          Hai già {LIMITS.activePerAccount} automazioni accese: spegnine una prima di accendere questa.
        </p>
      ) : (
        <ActivateButton id={id} token={sum.token} />
      )}
    </div>
  )
}
