import 'server-only'
import { and, eq, isNotNull, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withMailDb, type Tx } from '@/db/client'
import { automationRunsState, contractEvents, contracts, emailMessages, tasks, timelineEvents, type ContractEventKind } from '@/db/schema'
import type { EmailContent } from '@/features/email/blocks'
import { mailBaseUrl } from '@/features/email/tokens'
import { romeDay, utcToRomeLocal } from '@/lib/rome-time'
import { dueAlerts, longDay, type DueAlert } from './dates'

// The morning of the contracts (tappa 14, Task 3), once a day from 8:00 Rome time: alerts before the end and before
// the cancellation deadline, the end of the contracts without tacit renewal, a reminder to record the renewal of
// the others (choice 4B: the CRM does not renew by itself). Every alert happens once (key in contract_events), makes
// a task for the owner due today (the worker then notifies it) and goes in one email "Contratti da guardare".

export const CONTRACTS_HOUR = 8

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export function alertText(a: DueAlert, title: string): { task: string; line: string } {
  switch (a.kind) {
    case 'alert_end':
      return { task: `Contratto in scadenza: ${title}`, line: `“${title}” finisce il ${longDay(a.endsOn)} (tra ${a.days} giorni)` }
    case 'alert_notice':
      return {
        task: `Decidi se disdire: ${title}`,
        line: `“${title}”: l’ultimo giorno per mandare la disdetta è il ${longDay(a.deadline)}, poi si rinnova da solo`,
      }
    case 'alert_renew':
      return { task: `Registra il rinnovo: ${title}`, line: `“${title}” è finito il ${longDay(a.endsOn)} e si rinnova da solo: registra il rinnovo` }
    case 'expired':
      return { task: `Contratto scaduto: ${title}`, line: `“${title}” è scaduto il ${longDay(a.endsOn)}` }
  }
}

export function contractsEmail(opts: { business: string; lines: string[]; url: string }): EmailContent {
  const n = opts.lines.length
  return {
    subject: `Contratti da guardare: ${n === 1 ? '1 avviso' : `${n} avvisi`} – ${opts.business}`,
    blocks: [
      { id: 'title', type: 'heading', text: 'Contratti da guardare', align: 'left' },
      { id: 'list', type: 'text', html: `<ul>${opts.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>`, align: 'left' },
      { id: 'go', type: 'button', label: 'Apri i contratti', href: opts.url, align: 'left' },
      {
        id: 'why',
        type: 'text',
        html: '<p>Ricevi questa email perché sei il responsabile di questi contratti nel CRM. Trovi gli avvisi anche tra le tue attività.</p>',
        align: 'left',
      },
    ],
  }
}

type Fired = { ownerUserId: string | null; line: string }

/** One account: alerts, expiries and tasks, as the mail role of that account. */
export async function contractsMorningFor(tx: Tx, accountId: string, now: Date): Promise<Fired[]> {
  const today = romeDay(now)
  const rows = await tx
    .select()
    .from(contracts)
    .where(and(eq(contracts.accountId, accountId), eq(contracts.status, 'active'), isNotNull(contracts.endsOn)))
  const fired: Fired[] = []
  for (const c of rows) {
    for (const a of dueAlerts(c, today)) {
      const kind: ContractEventKind = a.kind
      const claimed = await tx
        .insert(contractEvents)
        .values({ accountId, contractId: c.id, kind, key: a.key, data: { ...a } })
        .onConflictDoNothing()
        .returning({ id: contractEvents.id })
      if (claimed.length === 0) continue
      const text = alertText(a, c.title)
      if (a.kind === 'expired') {
        await tx
          .update(contracts)
          .set({ status: 'expired', updatedAt: now })
          .where(and(eq(contracts.accountId, accountId), eq(contracts.id, c.id)))
        for (const [entityType, entityId] of [
          ['contact', c.contactId],
          ['company', c.companyId],
        ] as const)
          if (entityId)
            await tx
              .insert(timelineEvents)
              .values({ accountId, entityType, entityId, kind: 'contract', actorUserId: null, data: { op: 'expired', title: c.title, contractId: c.id } })
      }
      await tx.insert(tasks).values({
        accountId,
        title: text.task.slice(0, 200),
        description: `${text.line}.\n\nApri il contratto: ${mailBaseUrl()}/contratti/${c.id}`,
        dueOn: today,
        priority: a.kind === 'alert_notice' ? 'high' : 'normal',
        assignedUserId: c.ownerUserId,
        contactId: c.contactId,
        companyId: c.companyId,
      })
      fired.push({ ownerUserId: c.ownerUserId, line: text.line })
    }
  }
  return fired
}

export async function runContractsMorning(now: Date): Promise<{ alerts: number; emails: number }> {
  const list = (await adminDb.execute<{ id: string; name: string }>(
    sql`select id, name from accounts where coalesce((modules->>'contracts')::boolean, false) and public.account_writable(id)`,
  )) as unknown as { id: string; name: string }[]
  let alerts = 0
  let emails = 0
  for (const a of list) {
    const fired = await withMailDb(a.id, tx => contractsMorningFor(tx, a.id, now))
    alerts += fired.length
    const owners = [...new Set(fired.map(f => f.ownerUserId).filter((u): u is string => !!u))]
    if (owners.length === 0) continue
    // Only members still in the account, with an email, who did not switch off the morning email.
    const people = (await adminDb.execute<{ user_id: string; email: string }>(sql`
      select m.user_id, u.email from memberships m
      join auth.users u on u.id = m.user_id
      left join user_preferences p on p.user_id = m.user_id
      where m.account_id = ${a.id} and m.user_id in (${sql.join(
        owners.map(o => sql`${o}::uuid`),
        sql`, `,
      )}) and u.email is not null and coalesce(p.morning_email, true)`)) as unknown as { user_id: string; email: string }[]
    for (const p of people) {
      const content = contractsEmail({ business: a.name, lines: fired.filter(f => f.ownerUserId === p.user_id).map(f => f.line), url: `${mailBaseUrl()}/contratti` })
      await withMailDb(a.id, tx => tx.insert(emailMessages).values({ accountId: a.id, toEmail: p.email, kind: 'system', subject: content.subject, body: content }))
      emails++
    }
  }
  return { alerts, emails }
}

/** Runs once a day after 8 in Rome, also if the worker restarts. */
export async function maybeRunContractsMorning(now: Date): Promise<boolean> {
  if (Number(utcToRomeLocal(now).slice(11, 13)) < CONTRACTS_HOUR) return false
  const today = romeDay(now)
  const claimed = await adminDb
    .insert(automationRunsState)
    .values({ key: 'contracts_morning', value: today, updatedAt: now })
    .onConflictDoUpdate({ target: automationRunsState.key, set: { value: today, updatedAt: now }, setWhere: sql`${automationRunsState.value} < ${today}` })
    .returning({ key: automationRunsState.key })
  if (claimed.length === 0) return false
  await runContractsMorning(now)
  return true
}

