import Link from 'next/link'
import { Plus } from 'lucide-react'
import { AutomationStatusBadge, KIND_LABEL } from '@/components/automations/automation-status'
import { EmptyState } from '@/components/layout/empty-state'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { Button } from '@/components/ui/button'
import { withUserDb } from '@/db/client'
import { listAutomations } from '@/features/automations/service'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { formatDateTime } from '@/lib/format'
import { guard } from '@/lib/guard'

export const metadata = { title: 'Automazioni' }

const people = (n: number) => (n === 1 ? '1 persona' : `${n.toLocaleString('it-IT')} persone`)

/** The automations of the business (design 2026-11-02 §6): what each does, its state, who is inside. */
export default async function AutomationsPage() {
  const ctx = await getAppContext()
  guard(ctx, 'automations')
  const rows = await withUserDb(ctx.userId, tx => listAutomations(tx, ctx.account.id))
  const canEdit = can(ctx.role, 'automations', 'edit')
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <PageHeader
        title="Automazioni"
        description="Le email che partono da sole: un benvenuto a chi si iscrive, gli auguri di compleanno, un invito a chi non torna da un po’."
        actions={
          canEdit && (
            <Button nativeButton={false} render={<Link href="/automazioni/nuova" />}>
              <Plus aria-hidden />
              Nuova automazione
            </Button>
          )
        }
      />
      <Panel className="p-0">
        {rows.length === 0 ? (
          <EmptyState
            title="Ancora nessuna automazione."
            text="Parti da un modello: il benvenuto in tre email o gli auguri di compleanno sono pronti in un minuto."
            action={
              canEdit ? (
                <Button nativeButton={false} render={<Link href="/automazioni/nuova" />}>
                  Parti da un modello
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className="divide-y">
            {rows.map(a => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <Link href={`/automazioni/${a.id}`} className="min-w-0 flex-1 hover:underline">
                  <span className="block font-medium">{a.name}</span>
                  <span className="block text-sm text-muted-foreground">
                    {KIND_LABEL[a.kind]} · dentro ora {people(a.inside)} · entrate in 30 giorni {a.entered30d.toLocaleString('it-IT')}
                  </span>
                </Link>
                <AutomationStatusBadge status={a.status} />
                <span className="text-sm text-muted-foreground tabular-nums">
                  {a.lastEmailAt ? `Ultima email ${formatDateTime(a.lastEmailAt)}` : 'Nessuna email partita'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  )
}
