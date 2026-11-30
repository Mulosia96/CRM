import { PageHeader } from '@/components/layout/page-header'
import { HelpChat } from './help-chat'

export const metadata = { title: 'Chiedi all’aiuto' }

/** "Chiedi all'aiuto" (plan tappa 9, Tasks 9 and 10): every plan and role. The conversation stays in the page. */
export default async function HelpChatPage({ searchParams }: PageProps<'/aiuto'>) {
  const { da } = await searchParams
  const from = typeof da === 'string' && da.startsWith('/') ? da.slice(0, 300) : null
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/guida', label: 'Guida del CRM' }}
        title="Chiedi all’aiuto"
        description="Fai una domanda su come si usa il CRM: l’aiuto risponde con la guida e ti dà i link. La conversazione non viene salvata."
      />
      <HelpChat from={from} />
    </div>
  )
}
