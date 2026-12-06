import Link from 'next/link'
import { guard } from '@/lib/guard'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { stageOverviewFor } from '@/features/stages/service'
import { STAGE_HELP, STAGE_LABEL, STAGES, type Stage } from '@/features/stages/stages'
import type { FilterGroup } from '@/features/segments/types'
import { StageRulesForm } from './rules-form'

export const metadata = { title: 'Fasi del lead' }

const filterFor = (s: Stage) => encodeURIComponent(JSON.stringify({ match: 'all', conditions: [{ field: 'stage', op: 'eq', value: s }] } satisfies FilterGroup))

/** Contatti → Fasi (plan tappa 10, Task 3): what each stage means, how many are in it, the automatic moves. */
export default async function StagesPage() {
  const ctx = await getAppContext()
  guard(ctx, 'contacts')
  const { counts, rules } = await stageOverviewFor({ userId: ctx.userId, accountId: ctx.account.id, role: ctx.role })
  const n = (v: number) => v.toLocaleString('it-IT')
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-6">
      <PageHeader
        back={{ href: '/contatti', label: 'Contatti' }}
        help="/guida/fasi"
        title="Fasi del lead"
        description="Il percorso di ogni persona e azienda, da quando ti conosce a quando diventa cliente fedele. La fase si cambia dalla scheda; alcune cambiano da sole, solo in avanti."
      />
      <Panel title="Le fasi" className="p-0 [&>div]:px-4 [&>div]:pt-4">
        <div role="region" aria-label="Le fasi" tabIndex={0} className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th scope="col" className="px-4 py-2 font-medium">
                  Fase
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  Cosa vuol dire
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Persone
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Aziende
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {STAGES.map(s => (
                <tr key={s}>
                  <th scope="row" className="px-4 py-2 text-left font-medium whitespace-nowrap">
                    {STAGE_LABEL[s]}
                  </th>
                  <td className="px-4 py-2 text-muted-foreground">{STAGE_HELP[s]}</td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    <Link href={`/contatti?filtro=${filterFor(s)}`} className="hover:underline" aria-label={`${n(counts[s].contacts)} persone in ${STAGE_LABEL[s]}`}>
                      {n(counts[s].contacts)}
                    </Link>
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    <Link href={`/aziende?filtro=${filterFor(s)}`} className="hover:underline" aria-label={`${n(counts[s].companies)} aziende in ${STAGE_LABEL[s]}`}>
                      {n(counts[s].companies)}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <section aria-labelledby="stage-rules" className="space-y-3">
        <div>
          <h2 id="stage-rules" className="text-lg font-semibold">
            Passaggi automatici
          </h2>
          <p className="text-sm text-muted-foreground">
            Portano una persona o un’azienda solo in avanti, mai indietro, e non toccano chi è in “Altro”. Ogni passaggio resta nella cronologia della scheda.
          </p>
        </div>
        <StageRulesForm initial={rules} canEdit={can(ctx.role, 'settings', 'edit')} />
      </section>
    </div>
  )
}
