import { PageHeader } from '@/components/layout/page-header'
import { withUserDb } from '@/db/client'
import { templatesFor } from '@/features/automations/service'
import { listMailingLists } from '@/features/mailing-lists/service'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { TemplatePicker } from './template-picker'

export const metadata = { title: 'Nuova automazione' }

/** Where an automation starts: a ready-made one (copied, then changed freely) or from zero. */
export default async function NewAutomationPage() {
  const ctx = await getAppContext()
  guard(ctx, 'automations', 'edit')
  const { templates, lists } = await withUserDb(ctx.userId, async tx => ({
    templates: await templatesFor(tx, ctx.account.id),
    lists: await listMailingLists(tx, ctx.account.id),
  }))
  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/automazioni', label: 'Tutte le automazioni' }}
        title="Nuova automazione"
        description="Parti da un modello pronto o da zero: nasce in bozza, e parte solo quando la accendi."
      />
      <TemplatePicker
        templates={templates.map(t => ({ key: t.key, name: t.name, description: t.description, needsList: t.needs === 'list' }))}
        lists={lists.map(l => ({ id: l.id, name: l.name }))}
      />
    </div>
  )
}
