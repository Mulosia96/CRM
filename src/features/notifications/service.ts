import 'server-only'
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb, type Tx } from '@/db/client'
import { emailMessages, memberships, notifications, roles } from '@/db/schema'
import { can, cleanPermissions, type Area, type Action, type RoleGrant } from '@/features/members/permissions'
import { ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { mailBaseUrl } from '@/features/email/tokens'

export type Member = { userId: string; email: string; role: RoleGrant }

/** The members of an account with their role and address (system lookup: the worker has no user). */
export async function membersOf(accountId: string): Promise<Member[]> {
  const rows = (await adminDb.execute<{ user_id: string; email: string; preset: string | null; name: string; permissions: unknown; role_id: string }>(sql`
    select m.user_id, u.email, r.preset, r.name, r.permissions, r.id as role_id
    from ${memberships} m join ${roles} r on r.id = m.role_id join auth.users u on u.id = m.user_id
    where m.account_id = ${accountId}`)) as unknown as {
    user_id: string
    email: string
    preset: string | null
    name: string
    permissions: unknown
    role_id: string
  }[]
  return rows.map(r => ({
    userId: r.user_id,
    email: r.email,
    role: {
      roleId: r.role_id,
      name: r.name,
      preset: (r.preset as RoleGrant['preset']) ?? null,
      owner: r.preset === 'titolare',
      permissions: cleanPermissions(r.permissions),
    },
  }))
}

export type Recipients = { userIds: string[] } | { role: 'owner' | 'campaigns_senders' } | { permission: [Area, Action][] }

/** Who gets a notice: chosen people (still members), the owner, or everyone who can do one of the things. */
export function pickRecipients(members: Member[], to: Recipients): Member[] {
  if ('userIds' in to) return members.filter(m => to.userIds.includes(m.userId))
  if ('role' in to) return to.role === 'owner' ? members.filter(m => m.role.owner) : members.filter(m => can(m.role, 'campaigns', 'send'))
  return members.filter(m => to.permission.some(([area, action]) => can(m.role, area, action)))
}

/**
 * Writes a notice for each recipient and queues a service email to them (kind 'system').
 * `tx` is a transaction of the worker (crm_mail) on the account. A recipient who cannot see the contacts
 * gets the notice without the person's name and link.
 */
export async function notify(
  tx: Tx,
  opts: {
    accountId: string
    recipients: Member[]
    title: string
    body?: string
    /** Same text with the person's name taken out, for who cannot see the contacts. */
    bodyWithoutPerson?: string
    href?: string
    contactId?: string | null
  },
): Promise<number> {
  if (opts.recipients.length === 0) return 0
  const base = mailBaseUrl()
  for (const m of opts.recipients) {
    const seesPeople = can(m.role, 'contacts', 'view')
    const body = seesPeople ? opts.body : (opts.bodyWithoutPerson ?? opts.body)
    const href = opts.contactId && !seesPeople ? undefined : opts.href
    await tx.insert(notifications).values({
      accountId: opts.accountId,
      userId: m.userId,
      title: opts.title,
      body: body ?? null,
      href: href ?? null,
      contactId: seesPeople ? (opts.contactId ?? null) : null,
    })
    await tx.insert(emailMessages).values({
      accountId: opts.accountId,
      toEmail: m.email,
      kind: 'system',
      subject: opts.title,
      body: {
        subject: opts.title,
        blocks: [
          { id: 'title', type: 'heading', text: opts.title, align: 'left' },
          ...(body ? [{ id: 'what', type: 'text', html: `<p>${escapeHtml(body)}</p>`, align: 'left' }] : []),
          ...(href ? [{ id: 'go', type: 'button', label: 'Apri nel CRM', href: `${base}${href}`, align: 'left' }] : []),
        ],
      },
    })
  }
  return opts.recipients.length
}

const escapeHtml = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export type NotificationRow = { id: string; title: string; body: string | null; href: string | null; readAt: Date | null; createdAt: Date }

export async function listNotifications(tx: Tx, accountId: string, opts: { unreadOnly?: boolean; limit?: number } = {}): Promise<NotificationRow[]> {
  return tx
    .select({
      id: notifications.id,
      title: notifications.title,
      body: notifications.body,
      href: notifications.href,
      readAt: notifications.readAt,
      createdAt: notifications.createdAt,
    })
    .from(notifications)
    .where(and(eq(notifications.accountId, accountId), opts.unreadOnly ? isNull(notifications.readAt) : undefined))
    .orderBy(desc(notifications.createdAt))
    .limit(opts.limit ?? 30)
}

export async function unreadCount(tx: Tx, accountId: string): Promise<number> {
  const [{ n }] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(eq(notifications.accountId, accountId), isNull(notifications.readAt)))
  return n
}

/** Marks the user's own notices as read (the database lets a user change only read_at of their own). */
export async function markReadFor(ctx: ServiceCtx, ids: string[] | 'all'): Promise<ActionResult<null>> {
  await withUserDb(ctx.userId, tx =>
    tx
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.accountId, ctx.accountId), isNull(notifications.readAt), ids === 'all' ? undefined : inArray(notifications.id, ids))),
  )
  return ok(null)
}
