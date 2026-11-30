import { PageHeader } from '@/components/layout/page-header'
import { ChatTicketForm, TicketForm } from './ticket-form'

export const metadata = { title: 'Scrivi all’assistenza' }

export default async function NewTicketPage({ searchParams }: PageProps<'/assistenza/nuova'>) {
  const { da, chat } = await searchParams
  const from = typeof da === 'string' && da.startsWith('/') ? da.slice(0, 300) : null
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/assistenza', label: 'Le mie segnalazioni' }}
        title="Scrivi all’assistenza"
        description="Rispondiamo per email, di solito entro un giorno lavorativo."
      />
      {chat === '1' ? <ChatTicketForm from={from} /> : <TicketForm from={from} />}
    </div>
  )
}
