import 'server-only'
import { sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withMailDb } from '@/db/client'
import { emailMessages } from '@/db/schema'
import { mailBaseUrl } from '@/features/email/tokens'

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export type SystemNotice = { subject: string; title: string; text: string; button?: { label: string; path: string } }

/** A service email ('system': it leaves also when the account is read-only) to some addresses, tied to an account. */
export async function emailPeople(accountId: string, to: string[], n: SystemNotice, why: string) {
  if (to.length === 0) return 0
  const blocks = [
    { id: 'title', type: 'heading' as const, text: n.title, align: 'left' as const },
    {
      id: 'text',
      type: 'text' as const,
      html: n.text
        .split('\n\n')
        .map(p => `<p>${esc(p)}</p>`)
        .join(''),
      align: 'left' as const,
    },
    ...(n.button ? [{ id: 'go', type: 'button' as const, label: n.button.label, href: `${mailBaseUrl()}${n.button.path}`, align: 'left' as const }] : []),
    { id: 'why', type: 'text' as const, html: `<p>${esc(why)}</p>`, align: 'left' as const },
  ]
  await withMailDb(accountId, tx =>
    tx
      .insert(emailMessages)
      .values(to.map(email => ({ accountId, toEmail: email, kind: 'system' as const, subject: n.subject, body: { subject: n.subject, blocks } }))),
  )
  return to.length
}

/**
 * A service email to the owners of an account about its subscription (trial ending, payment failed, cancelled…).
 */
export async function emailOwners(accountId: string, n: SystemNotice) {
  const owners = (await adminDb.execute<{ email: string; name: string }>(sql`
    select u.email, a.name from memberships m
    join roles r on r.id = m.role_id and r.preset = 'titolare'
    join auth.users u on u.id = m.user_id
    join accounts a on a.id = m.account_id
    where m.account_id = ${accountId} and u.email is not null`)) as unknown as { email: string; name: string }[]
  if (owners.length === 0) return 0
  return emailPeople(
    accountId,
    owners.map(o => o.email),
    n,
    `Ricevi questa email perché sei titolare di ${owners[0].name} nel CRM.`,
  )
}
