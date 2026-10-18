import { can } from '@/features/members/permissions'
import { listMembers } from '@/features/members/service'
import { getAppContext } from '@/lib/context'
import { MembersManager } from './members-manager'

export const metadata = { title: 'Utenti' }

export default async function MembersPage() {
  const ctx = await getAppContext()
  const members = await listMembers({ userId: ctx.userId, accountId: ctx.account.id, role: ctx.role })
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <div>
        <h1 className="text-2xl font-semibold">Utenti</h1>
        <p className="text-muted-foreground">Le persone che lavorano nel CRM di {ctx.account.name}.</p>
      </div>
      <MembersManager members={members} canManage={can(ctx.role, 'manage_members')} />
    </div>
  )
}
