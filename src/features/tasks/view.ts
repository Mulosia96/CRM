import 'server-only'
import type { TaskItem } from '@/components/tasks/tasks'
import { can, type RoleGrant } from '@/features/members/permissions'
import type { TaskRow } from './service'

/** Rows of the database → what the lists and the columns show (assignee by email, what this role may do). */
export function taskItems(rows: TaskRow[], ctx: { userId: string; role: RoleGrant }, members: { userId: string; email: string }[]): TaskItem[] {
  const email = new Map(members.map(m => [m.userId, m.email]))
  const edit = can(ctx.role, 'tasks', 'edit')
  const del = can(ctx.role, 'tasks', 'delete')
  return rows.map(r => ({
    id: r.id,
    title: r.title,
    description: r.description,
    assignedUserId: r.assignedUserId,
    assignee: r.assignedUserId && r.assignedUserId !== ctx.userId ? (email.get(r.assignedUserId) ?? 'un collaboratore') : null,
    dueOn: r.dueOn,
    dueTime: r.dueTime,
    priority: r.priority,
    status: r.status,
    about: r.about,
    aboutHref: r.aboutHref,
    link: {
      ...(r.contactId ? { contactId: r.contactId } : {}),
      ...(r.companyId ? { companyId: r.companyId } : {}),
      ...(r.dealId ? { dealId: r.dealId } : {}),
      ...(r.campaignId ? { campaignId: r.campaignId } : {}),
    },
    fromAutomation: r.automationId !== null,
    canEdit: edit,
    canMove: edit || r.assignedUserId === ctx.userId,
    canDelete: del,
  }))
}
