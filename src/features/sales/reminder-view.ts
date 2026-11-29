import 'server-only'
import type { ReminderItem } from '@/components/sales/reminders'
import type { ReminderRow } from './reminders'

/** Rows of the database → what the reminder list shows (assignee by email, delete only for owner or author). */
export function reminderItems(rows: ReminderRow[], ctx: { userId: string; isOwner: boolean }, members: { userId: string; email: string }[]): ReminderItem[] {
  const email = new Map(members.map(m => [m.userId, m.email]))
  return rows.map(r => ({
    id: r.id,
    title: r.title,
    dueOn: r.dueOn,
    dueTime: r.dueTime,
    done: r.doneAt !== null,
    assignee: r.assignedUserId && r.assignedUserId !== ctx.userId ? (email.get(r.assignedUserId) ?? 'un collaboratore') : null,
    about: r.about,
    aboutHref: r.aboutHref,
    canDelete: ctx.isOwner || r.createdBy === ctx.userId,
  }))
}
