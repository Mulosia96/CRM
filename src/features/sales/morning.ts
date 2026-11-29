import 'server-only'
import { sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withMailDb } from '@/db/client'
import { automationRunsState, emailMessages } from '@/db/schema'
import type { EmailContent } from '@/features/email/blocks'
import { mailBaseUrl } from '@/features/email/tokens'
import { romeDay, utcToRomeLocal } from '@/lib/rome-time'
import { expireQuotesTx } from './quotes'

// The morning work of the sales part (plan tappa 7, Task 8), once a day from 8:00 Rome time, also if the worker
// restarts: quotes past their validity become "expired", and whoever has reminders for today or late gets one email.

export const MORNING_HOUR = 8

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const shortDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', timeZone: 'UTC' })

type Due = { account_id: string; account_name: string; user_id: string; email: string; title: string; due_on: string; due_time: string | null }

/** The email of one person for one account: only the titles (what they are about may be hidden to their role). */
export function morningEmail(opts: {
  business: string
  today: string
  items: { title: string; dueOn: string; dueTime: string | null }[]
  url: string
}): EmailContent {
  const n = opts.items.length
  const rows = opts.items
    .map(
      i =>
        `<li>${esc(i.title)}${i.dueOn < opts.today ? ` <em>(in ritardo, era per il ${shortDay(i.dueOn)})</em>` : i.dueTime ? ` <em>alle ${i.dueTime}</em>` : ''}</li>`,
    )
    .join('')
  return {
    subject: `Da fare oggi: ${n === 1 ? '1 promemoria' : `${n} promemoria`} – ${opts.business}`,
    blocks: [
      { id: 'title', type: 'heading', text: 'Da fare oggi', align: 'left' },
      { id: 'list', type: 'text', html: `<ul>${rows}</ul>`, align: 'left' },
      { id: 'go', type: 'button', label: 'Apri i promemoria', href: opts.url, align: 'left' },
      { id: 'why', type: 'text', html: '<p>Ricevi questa email perché hai promemoria nel CRM. Puoi spegnerla dalla pagina Promemoria.</p>', align: 'left' },
    ],
  }
}

/** Runs the morning work if it is past 8 in Rome and it did not run today. Returns whether it ran. */
export async function maybeRunMorning(now: Date): Promise<boolean> {
  if (Number(utcToRomeLocal(now).slice(11, 13)) < MORNING_HOUR) return false
  const today = romeDay(now)
  const claimed = await adminDb
    .insert(automationRunsState)
    .values({ key: 'sales_morning', value: today, updatedAt: now })
    .onConflictDoUpdate({ target: automationRunsState.key, set: { value: today, updatedAt: now }, setWhere: sql`${automationRunsState.value} < ${today}` })
    .returning({ key: automationRunsState.key })
  if (claimed.length === 0) return false
  await runMorning(now)
  return true
}

export async function runMorning(now: Date): Promise<{ expired: number; emails: number }> {
  const today = romeDay(now)
  const accounts = (await adminDb.execute<{ id: string }>(sql`select id from accounts where coalesce((modules->>'sales')::boolean, false)`)) as unknown as {
    id: string
  }[]
  let expired = 0
  for (const a of accounts) expired += await withMailDb(a.id, tx => expireQuotesTx(tx, a.id, now))

  // Mine = assigned to me, or written by me for nobody; only members still in the account, and who did not switch it off.
  const due = (await adminDb.execute<Due>(sql`
    select r.account_id, a.name as account_name, m.user_id, u.email, r.title, r.due_on::text as due_on, r.due_time
    from reminders r
    join accounts a on a.id = r.account_id and coalesce((a.modules->>'sales')::boolean, false)
    join memberships m on m.account_id = r.account_id and m.user_id = coalesce(r.assigned_user_id, r.created_by)
    join auth.users u on u.id = m.user_id
    left join user_preferences p on p.user_id = m.user_id
    where r.done_at is null and r.due_on <= ${today}::date and coalesce(p.morning_email, true) and u.email is not null
    order by r.account_id, m.user_id, r.due_on, r.due_time nulls last, r.created_at`)) as unknown as Due[]

  const groups = new Map<string, Due[]>()
  for (const d of due) {
    const key = `${d.account_id}|${d.user_id}`
    groups.set(key, [...(groups.get(key) ?? []), d])
  }
  const url = `${mailBaseUrl()}/promemoria`
  for (const items of groups.values()) {
    const first = items[0]
    const content = morningEmail({
      business: first.account_name,
      today,
      url,
      items: items.slice(0, 30).map(i => ({ title: i.title, dueOn: i.due_on, dueTime: i.due_time })),
    })
    await withMailDb(first.account_id, tx =>
      tx.insert(emailMessages).values({ accountId: first.account_id, toEmail: first.email, kind: 'system', subject: content.subject, body: content }),
    )
  }
  return { expired, emails: groups.size }
}
