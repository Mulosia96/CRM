import 'server-only'
import Link from 'next/link'
import { withUserDb } from '@/db/client'
import { can } from '@/features/members/permissions'
import { myTasksToday } from '@/features/tasks/service'
import { taskItems } from '@/features/tasks/view'
import type { AppContext } from '@/lib/context'
import { TaskList } from './tasks'

/** "Le mie attività" in Inizio: mine still open, due by today or without a day. Nothing when there are none. */
export async function MyTasks({ ctx, today }: { ctx: AppContext; today: string }) {
  if (!can(ctx.role, 'tasks', 'view')) return null
  const rows = await withUserDb(ctx.userId, tx => myTasksToday(tx, ctx.account.id, ctx.userId, today))
  if (rows.length === 0) return null
  return (
    <section className="rounded-xl border bg-card p-4">
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">Le mie attività</h2>
        <Link href="/attivita" className="text-sm text-primary underline-offset-4 hover:underline">
          Tutte le attività
        </Link>
      </div>
      <TaskList items={taskItems(rows, ctx, [])} today={today} members={[{ userId: ctx.userId, email: '' }]} meId={ctx.userId} />
    </section>
  )
}
