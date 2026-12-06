import { notFound } from 'next/navigation'
import { listEvents } from '@/features/events/service'
import { formatDate } from '@/lib/format'
import { AutomationStatusBadge, KIND_LABEL } from '@/components/automations/automation-status'
import { PageHeader } from '@/components/layout/page-header'
import type { Allowed, Choices } from '@/components/automations/types'
import { withUserDb } from '@/db/client'
import { LinkedTo } from '@/components/links/linked-to'
import { linksOf } from '@/features/links/service'
import type { Schedule } from '@/features/automations/cadence'
import { describeTrigger } from '@/features/automations/describe'
import { validateAutomation, type Step, type Trigger } from '@/features/automations/schema'
import { getAutomation, peopleOnSteps, validationCtxFor } from '@/features/automations/service'
import { listCampaigns } from '@/features/campaigns/service'
import { listCustomFields } from '@/features/custom-fields/service'
import { listRewards } from '@/features/loyalty/service'
import { LEVEL_LABEL, LEVEL_ORDER } from '@/features/loyalty/rules'
import { listMailingLists } from '@/features/mailing-lists/service'
import { planHasAutomations } from '@/features/billing/limits'
import { can } from '@/features/members/permissions'
import { listMembers } from '@/features/members/service'
import { listSegments } from '@/features/segments/service'
import { listForms } from '@/features/sites/forms'
import { listTags } from '@/features/tags/service'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { namesOf } from '@/components/automations/types'
import { AutomationEditor } from './automation-editor'
import { StateControls } from './state-controls'
import { AutomationTabs } from './tabs'

export const metadata = { title: 'Automazione' }

const UUID = /^[0-9a-f-]{36}$/i

/** One automation: its start and its steps, as a schema to read and change. */
export default async function AutomationPage({ params }: PageProps<'/automazioni/[id]'>) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const ctx = await getAppContext()
  guard(ctx, 'automations')
  const acc = ctx.account.id
  const modules = ctx.account.modules
  const data = await withUserDb(ctx.userId, async tx => {
    const found = await getAutomation(tx, acc, id)
    if (!found) return null
    const steps = found.automation.steps as Step[]
    const choices: Choices = {
      lists: (await listMailingLists(tx, acc)).map(l => ({ id: l.id, name: l.name })),
      segments: (await listSegments(tx, acc, 'contact')).map(s => ({ id: s.id, name: s.name })),
      tags: (await listTags(tx, acc)).map(t => ({ id: t.id, name: t.name })),
      forms: (await listForms(tx, acc)).map(f => ({ id: f.id, name: f.name })),
      rewards: modules.loyalty ? (await listRewards(tx, acc)).map(r => ({ id: r.id, name: r.name })) : [],
      campaigns: (await listCampaigns(tx, acc)).filter(c => !c.automationId).map(c => ({ id: c.id, name: c.name })),
      emails: found.emails.map(e => ({ id: e.id, name: e.name })),
      users: [],
      dateFields: (await listCustomFields(tx, acc, 'contact')).filter(d => d.type === 'date').map(d => ({ id: d.key, name: d.label })),
      levels: modules.loyalty ? LEVEL_ORDER.map(k => ({ id: k, name: LEVEL_LABEL[k] })) : [],
      events: modules.events
        ? await listEvents(tx, acc).then(({ next, past }) => [...next, ...past].map(e => ({ id: e.id, name: `${e.name} (${formatDate(e.startsOn)})` })))
        : [],
    }
    const check = validateAutomation({ kind: found.automation.kind, trigger: found.automation.trigger, steps }, await validationCtxFor(tx, acc, id, ctx.role))
    const links = await linksOf(tx, { accountId: acc, role: ctx.role, modules }, 'automation', id)
    return { ...found, steps, choices, links, errors: check.ok ? [] : check.errors, people: await peopleOnSteps(tx, id, steps) }
  })
  if (!data) notFound()
  const members = await listMembers({ userId: ctx.userId, accountId: acc, role: ctx.role })
  const choices: Choices = { ...data.choices, users: members.map(m => ({ id: m.userId, name: m.isMe ? `${m.email} (tu)` : m.email })) }
  const a = data.automation
  const allowed: Allowed = {
    tags: can(ctx.role, 'contacts', 'edit'),
    lists: can(ctx.role, 'lists', 'edit'),
    loyalty: modules.loyalty,
    orders: modules.orders,
    campaigns: modules.campaigns,
    sales: modules.sales,
    tasks: can(ctx.role, 'tasks', 'edit'),
    events: modules.events,
    contracts: !!modules.contracts && can(ctx.role, 'sales', 'view'),
  }
  const trigger = a.trigger as Trigger
  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/automazioni', label: 'Tutte le automazioni' }}
        title={a.name}
        description={`${KIND_LABEL[a.kind]} · ${describeTrigger(trigger, namesOf(choices))}`}
        actions={
          <>
            <AutomationStatusBadge status={a.status} />
            {can(ctx.role, 'automations', 'send') && (
              <StateControls id={a.id} status={a.status} inside={Object.values(data.people).reduce((n, x) => n + x, 0)} />
            )}
          </>
        }
      />
      <AutomationTabs id={a.id} current="schema" />
      {!(await planHasAutomations(ctx.account.id)) && (
        <p className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm">
          Le automazioni sono nel piano Pro: puoi modificarla, ma si accende solo con il Pro.
        </p>
      )}
      <AutomationEditor
        id={a.id}
        kind={a.kind}
        status={a.status}
        initial={{ trigger, steps: data.steps, reentry: a.reentry, reentryDays: a.reentryDays, schedule: (a.schedule as Schedule | null) ?? null }}
        choices={choices}
        allowed={allowed}
        people={data.people}
        initialErrors={data.errors}
        canEdit={can(ctx.role, 'automations', 'edit')}
      />
      <LinkedTo groups={data.links} empty={null} />
    </div>
  )
}
