import { PageHeader } from '@/components/layout/page-header'
import { withUserDb } from '@/db/client'
import { listOwnTemplates } from '@/features/landing/service'
import { READY_TEMPLATES } from '@/features/landing/templates'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { NewPageForm } from './new-page-form'

export const metadata = { title: 'Nuova landing page' }

export default async function NewLandingPage() {
  const ctx = await getAppContext()
  guard(ctx, 'sites', 'edit')
  const own = await withUserDb(ctx.userId, tx => listOwnTemplates(tx, ctx.account.id))
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/landing', label: 'Landing page' }}
        title="Nuova landing page"
        description="Scegli da dove partire: poi cambi tutto quello che vuoi."
      />
      <NewPageForm ready={READY_TEMPLATES.map(t => ({ key: t.key, name: t.name, description: t.description }))} own={own} />
    </div>
  )
}
