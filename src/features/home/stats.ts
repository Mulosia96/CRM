import 'server-only'
import { and, count, desc, eq, isNull, sql } from 'drizzle-orm'
import type { Tx } from '@/db/client'
import { companies, consents, contacts } from '@/db/schema'
import { countSegment, listSegments } from '@/features/segments/service'

export type HomeStats = {
  contacts: number
  companies: number
  newContactsThisMonth: number
  bySource: { source: string; count: number }[]
  withEmailConsent: number
  /** count is null when the segment's definition no longer works */
  segments: { id: string; name: string; count: number | null }[]
}

/** Numbers for the home page of stage 1 (the full dashboard comes in stage 5). Trash excluded, months in Rome time. */
export async function homeStats(tx: Tx, accountId: string): Promise<HomeStats> {
  const liveContacts = and(eq(contacts.accountId, accountId), isNull(contacts.deletedAt))
  const monthStart = sql`(date_trunc('month', now() at time zone 'Europe/Rome')) at time zone 'Europe/Rome'`

  const [[{ n: contactCount }], [{ n: companyCount }], [{ n: newThisMonth }], bySource, [{ n: consenting }], segs] = await Promise.all([
    tx.select({ n: count() }).from(contacts).where(liveContacts),
    tx
      .select({ n: count() })
      .from(companies)
      .where(and(eq(companies.accountId, accountId), isNull(companies.deletedAt))),
    tx
      .select({ n: count() })
      .from(contacts)
      .where(and(liveContacts, sql`${contacts.createdAt} >= ${monthStart}`)),
    tx
      .select({ source: contacts.source, count: count() })
      .from(contacts)
      .where(liveContacts)
      .groupBy(contacts.source)
      .orderBy(desc(count())),
    // People whose latest email-marketing consent is "granted".
    tx
      .select({ n: count() })
      .from(contacts)
      .where(
        and(
          liveContacts,
          sql`(select ${consents.status} from ${consents} where ${consents.accountId} = ${accountId} and ${consents.contactId} = ${contacts.id} and ${consents.purpose} = 'email_marketing' order by ${consents.recordedAt} desc limit 1) = 'granted'`,
        ),
      ),
    listSegments(tx, accountId),
  ])

  const segments = []
  for (const s of segs.slice(0, 8)) segments.push({ id: s.id, name: s.name, count: await countSegment(tx, accountId, s.id) })

  return {
    contacts: contactCount,
    companies: companyCount,
    newContactsThisMonth: newThisMonth,
    bySource,
    withEmailConsent: consenting,
    segments,
  }
}
