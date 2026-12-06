import 'server-only'
import { withUserDb } from '@/db/client'
import { can } from '@/features/members/permissions'
import { listMembers } from '@/features/members/service'
import { listTasks } from '@/features/tasks/service'
import { taskItems } from '@/features/tasks/view'
import type { AppContext } from '@/lib/context'
import { romeDay } from '@/lib/rome-time'
import { RecordTasksBox } from './record-tasks-box'
import type { TaskLink } from './tasks'

/** The open tasks of a person, company or deal, with "Aggiungi un’attività" (plan tappa 10, Task 5). */
export async function RecordTasks({ ctx, link }: { ctx: AppContext; link: TaskLink }) {
  if (!can(ctx.role, 'tasks', 'view')) return null
  const [rows, members] = await Promise.all([
    withUserDb(ctx.userId, tx => listTasks(tx, ctx.account.id, ctx.userId, { who: 'all', status: 'open', ...link }, 30)),
    listMembers({ userId: ctx.userId, accountId: ctx.account.id, role: ctx.role }),
  ])
  const people = members.map(m => ({ userId: m.userId, email: m.email }))
  return (
    <RecordTasksBox
      items={taskItems(rows, ctx, people)}
      today={romeDay(new Date())}
      link={link}
      members={people}
      meId={ctx.userId}
      canAdd={can(ctx.role, 'tasks', 'edit')}
    />
  )
}
