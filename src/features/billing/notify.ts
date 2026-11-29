import 'server-only'
import { sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withMailDb } from '@/db/client'
import { emailMessages } from '@/db/schema'
import { mailBaseUrl } from '@/features/email/tokens'

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * A service email to the owners of an account about its subscription (trial ending, payment failed, cancelled…).
 * It is a 'system' email: it leaves also when the account is read-only.
 */
export async function emailOwners(accountId: string, n: { subject: string; title: string; text: string; button?: { label: string; path: string } }) {
  const owners = (await adminDb.execute<{ email: string; name: string }>(sql`
    select u.email, a.name from memberships m
    join roles r on r.id = m.role_id and r.preset = 'titolare'
    join auth.users u on u.id = m.user_id
    join accounts a on a.id = m.account_id
    where m.account_id = ${accountId} and u.email is not null`)) as unknown as { email: string; name: string }[]
  if (owners.length === 0) return 0
  const blocks = [
    { id: 'title', type: 'heading' as const, text: n.title, align: 'left' as const },
    { id: 'text', type: 'text' as const, html: `<p>${esc(n.text)}</p>`, align: 'left' as const },
    ...(n.button ? [{ id: 'go', type: 'button' as const, label: n.button.label, href: `${mailBaseUrl()}${n.button.path}`, align: 'left' as const }] : []),
    {
      id: 'why',
      type: 'text' as const,
      html: `<p>Ricevi questa email perché sei titolare di ${esc(owners[0].name)} nel CRM.</p>`,
      align: 'left' as const,
    },
  ]
  await withMailDb(accountId, tx =>
    tx
      .insert(emailMessages)
      .values(owners.map(o => ({ accountId, toEmail: o.email, kind: 'system' as const, subject: n.subject, body: { subject: n.subject, blocks } }))),
  )
  return owners.length
}
