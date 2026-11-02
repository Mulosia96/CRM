import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { getAppContext } from '@/lib/context'
import { PageHeader } from '@/components/layout/page-header'

export const metadata = { title: 'Non hai accesso' }

export default async function AccessDeniedPage() {
  const ctx = await getAppContext()
  return (
    <div className="mx-auto max-w-lg space-y-4 p-4 md:p-6">
      <PageHeader
        title="Non hai accesso"
        description={`Il tuo ruolo (${ctx.role.name}) non permette di aprire questa pagina. Se ti serve, chiedi al titolare di cambiare i permessi del tuo ruolo.`}
      />
      <Button nativeButton={false} render={<Link href="/inizio" />}>
        Torna all’inizio
      </Button>
    </div>
  )
}
