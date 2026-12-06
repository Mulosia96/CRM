import { PageHeader } from '@/components/layout/page-header'
import { WhatStep } from '@/components/campaigns/steps/what-step'
import { withUserDb } from '@/db/client'
import { can } from '@/features/members/permissions'
import { STEP_LABEL, STEPS } from '@/features/campaigns/steps'
import { listEvents } from '@/features/events/service'
import { getAppContext } from '@/lib/context'
import { formatDate } from '@/lib/format'
import { guard } from '@/lib/guard'

export const metadata = { title: 'Nuova campagna' }

/** Step 1 of a new campaign: the draft is made by "Avanti", so a page left open makes no empty drafts. */
export default async function NewCampaignPage({ searchParams }: PageProps<'/campagne/nuova'>) {
  const ctx = await getAppContext()
  guard(ctx, 'campaigns', 'edit')
  const { evento } = await searchParams
  const { next } = await withUserDb(ctx.userId, tx => listEvents(tx, ctx.account.id))
  // From the page of an event: an invitation to that event.
  const eventId = typeof evento === 'string' && next.some(e => e.id === evento) ? evento : null
  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <PageHeader back={{ href: '/campagne', label: 'Tutte le campagne' }} title="Nuova campagna" description="Cinque passi: potrai tornare indietro e cambiare tutto." />
      <nav aria-label="Passi della campagna" className="rounded-xl border bg-card p-2">
        <p className="px-2 py-1 text-sm font-medium sm:hidden">
          Passo 1 di {STEPS.length}: {STEP_LABEL.what}
        </p>
        <ol className="hidden gap-1 sm:flex">
          {STEPS.map((s, i) => (
            <li key={s} aria-current={i === 0 ? 'step' : undefined} className={`flex min-w-0 flex-1 items-center gap-2 rounded-lg px-3 py-2 text-sm ${i === 0 ? 'bg-muted font-semibold' : 'text-muted-foreground'}`}>
              <span aria-hidden className={`flex size-6 shrink-0 items-center justify-center rounded-full border text-xs tabular-nums ${i === 0 ? 'border-primary bg-primary text-primary-foreground' : ''}`}>
                {i + 1}
              </span>
              <span className="truncate">{STEP_LABEL[s]}</span>
            </li>
          ))}
        </ol>
      </nav>
      <WhatStep
        campaignId={null}
        initial={{ name: '', kind: eventId ? 'event' : 'promo', eventId }}
        events={next.map(e => ({ id: e.id, name: e.name, when: formatDate(e.startsOn) }))}
        canEdit
        canAutomate={can(ctx.role, 'automations', 'edit')}
      />
    </div>
  )
}
