import { guard } from '@/lib/guard'
import { withUserDb } from '@/db/client'
import { getProgram } from '@/features/loyalty/program'
import { listRewards } from '@/features/loyalty/service'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { ProgramForm } from './program-form'
import { RewardsManager } from './rewards-manager'
import { PageHeader } from '@/components/layout/page-header'

export const metadata = { title: 'Regole della fedeltà' }

export default async function LoyaltySettingsPage() {
  const ctx = await getAppContext()
  guard(ctx, 'loyalty_rules')
  const { program, rewards } = await withUserDb(ctx.userId, async tx => ({
    program: await getProgram(tx, ctx.account.id),
    rewards: await listRewards(tx, ctx.account.id),
  }))
  const canManage = can(ctx.role, 'loyalty_rules', 'edit')
  return (
    <div className="mx-auto max-w-3xl space-y-8 p-4 md:p-6">
      <PageHeader
        back={{ href: '/impostazioni', label: 'Impostazioni' }}
        title={<>Regole della fedeltà</>}
        description={
          <>{canManage ? 'Come i clienti guadagnano punti e cosa ricevono in cambio.' : 'Le regole della raccolta punti. Solo il titolare può cambiarle.'}</>
        }
      />
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Premi</h2>
        <RewardsManager rewards={rewards.map(r => ({ id: r.id, name: r.name, cost: r.cost, active: r.active }))} canManage={canManage} />
      </section>
      <ProgramForm program={program} rewards={rewards.map(r => ({ id: r.id, name: r.active ? r.name : `${r.name} (non attivo)` }))} canManage={canManage} />
    </div>
  )
}
