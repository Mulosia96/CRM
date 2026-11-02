import { redirect } from 'next/navigation'
import { withUserDb } from '@/db/client'
import { listRoles } from '@/features/members/roles'
import { getAppContext } from '@/lib/context'
import { RolesManager } from './roles-manager'

export const metadata = { title: 'Ruoli e permessi' }

export default async function RolesPage() {
  const ctx = await getAppContext()
  if (!ctx.role.owner) redirect('/accesso-negato')
  const roles = await withUserDb(ctx.userId, tx => listRoles(tx, ctx.account.id))
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4">
      <div>
        <h1 className="text-2xl font-semibold">Ruoli e permessi</h1>
        <p className="text-muted-foreground">
          Cosa può fare chi lavora nel CRM di {ctx.account.name}. Ogni persona ha un ruolo, che scegli in Utenti. I cambi valgono dalla pagina successiva che
          apre.
        </p>
      </div>
      <RolesManager roles={roles} />
    </div>
  )
}
