import { listRoles } from '@/features/members/roles'
import { listMembers } from '@/features/members/service'
import { withUserDb } from '@/db/client'
import { getAppContext } from '@/lib/context'
import { MembersManager } from './members-manager'
import { PageHeader } from '@/components/layout/page-header'

export const metadata = { title: 'Utenti' }

export default async function MembersPage() {
  const ctx = await getAppContext()
  const members = await listMembers({ userId: ctx.userId, accountId: ctx.account.id, role: ctx.role })
  const roles = (await withUserDb(ctx.userId, tx => listRoles(tx, ctx.account.id))).map(r => ({ id: r.id, name: r.name }))
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/impostazioni', label: 'Impostazioni' }}
        title={<>Utenti</>}
        description={<>Le persone che lavorano nel CRM di {ctx.account.name}.</>}
      />
      <MembersManager members={members} roles={roles} canManage={ctx.role.owner} />
    </div>
  )
}
