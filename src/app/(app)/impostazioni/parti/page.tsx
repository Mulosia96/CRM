import { guard } from '@/lib/guard'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { ModulesForm } from './modules-form'

export const metadata = { title: 'Parti del CRM' }

export default async function ModulesSettingsPage() {
  const ctx = await getAppContext()
  guard(ctx, 'settings')
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <div>
        <h1 className="text-2xl font-semibold">Parti del CRM</h1>
        <p className="text-muted-foreground">
          Accendi solo quello che usi: le parti spente spariscono dai menu e dalla ricerca. Contatti, aziende e segmenti sono sempre attivi.
        </p>
      </div>
      <ModulesForm initial={ctx.account.modules} canEdit={can(ctx.role, 'settings', 'edit')} />
    </div>
  )
}
