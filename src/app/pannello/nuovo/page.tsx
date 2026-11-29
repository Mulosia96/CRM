import { PageHeader } from '@/components/layout/page-header'
import { NewAccountForm } from './new-account-form'

export const metadata = { title: 'Nuovo account' }

export default function PanelNewAccountPage() {
  return (
    <>
      <PageHeader
        title="Nuovo account per un cliente"
        description="Il titolare riceve l’invito per scegliere la password e accetta le condizioni al primo ingresso. Tu hai 7 giorni di accesso di assistenza per preparare l’account, per esempio importando i suoi dati."
      />
      <NewAccountForm />
    </>
  )
}
