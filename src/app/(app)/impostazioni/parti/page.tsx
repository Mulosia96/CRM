import { guard } from '@/lib/guard'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { ModulesForm } from './modules-form'
import { PageHeader } from '@/components/layout/page-header'

export const metadata = { title: 'Parti del CRM' }

export default async function ModulesSettingsPage() {
  const ctx = await getAppContext()
  guard(ctx, 'settings')
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/impostazioni', label: 'Impostazioni' }}
        title={<>Parti del CRM</>}
        description={<>Accendi solo quello che usi: le parti spente spariscono dai menu e dalla ricerca. Contatti, aziende e segmenti sono sempre attivi.</>}
      />
      <ModulesForm initial={ctx.account.modules} canEdit={can(ctx.role, 'settings', 'edit')} />
    </div>
  )
}
