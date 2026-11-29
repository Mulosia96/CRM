import { redirect } from 'next/navigation'
import { withUserDb } from '@/db/client'
import { listRoles } from '@/features/members/roles'
import { getAppContext } from '@/lib/context'
import { RolesManager } from './roles-manager'
import { PageHeader } from '@/components/layout/page-header'

export const metadata = { title: 'Ruoli e permessi' }

export default async function RolesPage() {
  const ctx = await getAppContext()
  if (!ctx.role.owner) redirect('/accesso-negato')
  const roles = await withUserDb(ctx.userId, tx => listRoles(tx, ctx.account.id))
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-6">
      <PageHeader
        help="/guida/utenti-ruoli"
        back={{ href: '/impostazioni', label: 'Impostazioni' }}
        title={<>Ruoli e permessi</>}
        description={
          <>
            Cosa può fare chi lavora nel CRM di {ctx.account.name}. Ogni persona ha un ruolo, che scegli in Utenti. I cambi valgono dalla pagina successiva che
            apre.
          </>
        }
      />
      <p className="text-sm text-muted-foreground">
        Abbonamento e utenti: solo il titolare. Nessun ruolo può cambiare il piano, vedere i pagamenti o invitare persone.
      </p>
      <RolesManager roles={roles} />
    </div>
  )
}
