import { EventForm } from '@/components/events/event-form'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'

export const metadata = { title: 'Nuovo evento' }

export default async function NewEventPage() {
  const ctx = await getAppContext()
  guard(ctx, 'campaigns', 'edit')
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader back={{ href: '/eventi', label: 'Tutti gli eventi' }} title="Nuovo evento" />
      <Panel>
        <EventForm />
      </Panel>
    </div>
  )
}
