import 'server-only'
import { withUserDb } from '@/db/client'
import { listMembers } from '@/features/members/service'
import { listReminders } from '@/features/sales/reminders'
import { reminderItems } from '@/features/sales/reminder-view'
import type { AppContext } from '@/lib/context'
import { romeDay } from '@/lib/rome-time'
import { RemindersBox, type ReminderLink } from './reminders'

/** The open reminders of a person, company or deal that this user can see, with "Aggiungi un promemoria". */
export async function RecordReminders({ ctx, link }: { ctx: AppContext; link: ReminderLink }) {
  if (!ctx.account.modules.sales) return null
  const [rows, members] = await Promise.all([
    withUserDb(ctx.userId, tx => listReminders(tx, ctx.account.id, ctx.userId, { view: 'all', ...link }, 50)),
    listMembers({ userId: ctx.userId, accountId: ctx.account.id, role: ctx.role }),
  ])
  return (
    <RemindersBox
      items={reminderItems(rows, { userId: ctx.userId, isOwner: ctx.role.owner }, members)}
      today={romeDay(new Date())}
      link={link}
      members={members.map(m => ({ userId: m.userId, email: m.email }))}
      meId={ctx.userId}
    />
  )
}
