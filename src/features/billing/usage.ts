import 'server-only'
import { and, count, eq, gte, inArray, isNull, notInArray, type SQL } from 'drizzle-orm'
import type { PgColumn } from 'drizzle-orm/pg-core'
import { adminDb } from '@/db/admin'
import { companies, contacts, emailMessages, memberships } from '@/db/schema'
import { romeDay, romeLocalToUtc } from '@/lib/rome-time'

export type Usage = { users: number; contacts: number; emailsMonth: number }

/** Start of the current month in Rome: the email limit counts from there. */
export function romeMonthStart(now = new Date()): Date {
  return romeLocalToUtc(`${romeDay(now).slice(0, 7)}-01T00:00`)
}

/**
 * What the account uses against its plan limits (plan tappa 8, Tasks 3 and 6). Counted as the system so that every
 * role gets the same numbers: people and companies not in the bin, campaign and automation emails of the Rome month.
 */
export async function usageOf(accountId: string, now = new Date()): Promise<Usage> {
  const [[u], [c], [co], [e]] = await Promise.all([
    adminDb.select({ n: count() }).from(memberships).where(eq(memberships.accountId, accountId)),
    adminDb
      .select({ n: count() })
      .from(contacts)
      .where(and(eq(contacts.accountId, accountId), isNull(contacts.deletedAt))),
    adminDb
      .select({ n: count() })
      .from(companies)
      .where(and(eq(companies.accountId, accountId), isNull(companies.deletedAt))),
    adminDb
      .select({ n: count() })
      .from(emailMessages)
      .where(
        and(
          eq(emailMessages.accountId, accountId),
          inArray(emailMessages.kind, ['campaign', 'automation']),
          notInArray(emailMessages.status, ['skipped', 'failed']),
          gte(emailMessages.queuedAt, romeMonthStart(now)),
        ),
      ),
  ])
  return { users: u.n, contacts: c.n + co.n, emailsMonth: e.n }
}

/** The same numbers for many accounts at once (Simone's panel): four grouped queries instead of four per account. */
export async function usageOfMany(accountIds: string[], now = new Date()): Promise<Map<string, Usage>> {
  const out = new Map(accountIds.map(id => [id, { users: 0, contacts: 0, emailsMonth: 0 } as Usage]))
  if (accountIds.length === 0) return out
  const grouped = (table: Parameters<ReturnType<typeof adminDb.select>['from']>[0], col: PgColumn, where: SQL | undefined) =>
    adminDb
      .select({ id: col, n: count() })
      .from(table)
      .where(and(inArray(col, accountIds), where))
      .groupBy(col) as Promise<{ id: string; n: number }[]>
  const [u, c, co, e] = await Promise.all([
    grouped(memberships, memberships.accountId, undefined),
    grouped(contacts, contacts.accountId, isNull(contacts.deletedAt)),
    grouped(companies, companies.accountId, isNull(companies.deletedAt)),
    grouped(
      emailMessages,
      emailMessages.accountId,
      and(
        inArray(emailMessages.kind, ['campaign', 'automation']),
        notInArray(emailMessages.status, ['skipped', 'failed']),
        gte(emailMessages.queuedAt, romeMonthStart(now)),
      ),
    ),
  ])
  for (const r of u) out.get(r.id)!.users = r.n
  for (const r of [...c, ...co]) out.get(r.id)!.contacts += r.n
  for (const r of e) out.get(r.id)!.emailsMonth = r.n
  return out
}
