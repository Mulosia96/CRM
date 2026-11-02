import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { getAppContext } from '@/lib/context'

export const metadata = { title: 'Non hai accesso' }

export default async function AccessDeniedPage() {
  const ctx = await getAppContext()
  return (
    <div className="mx-auto max-w-lg space-y-4 p-6">
      <h1 className="text-2xl font-semibold">Non hai accesso</h1>
      <p className="text-muted-foreground">
        Il tuo ruolo ({ctx.role.name}) non permette di aprire questa pagina. Se ti serve, chiedi al titolare di cambiare i permessi del tuo ruolo.
      </p>
      <Button nativeButton={false} render={<Link href="/inizio" />}>
        Torna all’inizio
      </Button>
    </div>
  )
}
