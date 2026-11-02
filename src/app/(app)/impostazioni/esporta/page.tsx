import { guard } from '@/lib/guard'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { PageHeader } from '@/components/layout/page-header'

export const metadata = { title: 'Esporta tutti i dati' }

export default async function AccountExportPage() {
  const ctx = await getAppContext()
  guard(ctx, 'settings', 'export')
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/impostazioni', label: 'Impostazioni' }}
        title="Esporta tutti i dati"
        description={
          <>
            Scarica un archivio .zip con tutti i dati di {ctx.account.name}: persone, aziende, etichette, campi personalizzati, cronologia e segmenti. I dati
            sono tuoi e puoi portarli dove vuoi.
          </>
        }
      />
      {can(ctx.role, 'settings', 'export') ? (
        <Button nativeButton={false} render={<a href="/esporta/account" />}>
          <Download aria-hidden />
          Scarica l’archivio
        </Button>
      ) : (
        <p className="text-sm">Solo il titolare può scaricare tutti i dati.</p>
      )}
    </div>
  )
}
