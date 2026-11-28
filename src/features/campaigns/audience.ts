import { and, eq, inArray, isNull, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import type { Tx } from '@/db/client'
import { contacts, emailSuppressions, listSubscriptions, type Audience } from '@/db/schema'
import { segmentWhere } from '@/features/segments/service'
import { overWeeklyAdvice } from '@/features/email/weekly-advice'

export type ExcludeReason = 'noEmail' | 'noConsent' | 'unsubscribed' | 'blocked' | 'inTrash'
/** One way a person reaches the campaign (a list or a segment), with the reason it does not admit them, if any. */
export type Candidate = { contactId: string; email: string | null; via: 'list' | 'segment'; reason?: ExcludeReason }
export type Recipient = { contactId: string; email: string; via: 'list' | 'segment' }
export type AudienceResult = {
  recipients: Recipient[]
  excluded: Record<ExcludeReason, number> & { excludedByRule: number; sameEmail: number; overAdvice: number }
}

/** Most telling first: what the summary says for a person no path admits. */
const PRIORITY: ExcludeReason[] = ['inTrash', 'noEmail', 'blocked', 'noConsent', 'unsubscribed']

/**
 * Who receives a campaign (design 2026-11-02 §5.3): each person once, admitted by at least one path,
 * minus the exclusions, and one email per address however it is written.
 */
export function combineAudience(candidates: Candidate[], excludedIds: Set<string>): AudienceResult {
  const excluded: AudienceResult['excluded'] = {
    noEmail: 0,
    noConsent: 0,
    unsubscribed: 0,
    blocked: 0,
    inTrash: 0,
    excludedByRule: 0,
    sameEmail: 0,
    overAdvice: 0,
  }
  const byContact = new Map<string, Candidate[]>()
  for (const c of candidates) byContact.set(c.contactId, [...(byContact.get(c.contactId) ?? []), c])
  const recipients: Recipient[] = []
  const seen = new Set<string>()
  for (const [contactId, paths] of byContact) {
    if (excludedIds.has(contactId)) {
      excluded.excludedByRule++
      continue
    }
    const admitted = paths.find(p => !p.reason)
    if (!admitted) {
      excluded[PRIORITY.find(r => paths.some(p => p.reason === r)) ?? 'noConsent']++
      continue
    }
    const email = admitted.email!.trim().toLowerCase()
    if (seen.has(email)) {
      excluded.sameEmail++
      continue
    }
    seen.add(email)
    recipients.push({ contactId, email, via: admitted.via })
  }
  return { recipients, excluded }
}

const CHUNK = 1000

/**
 * Latest consent to promotional emails of the contact of the current row. The outer column is written out:
 * inside select() drizzle renders contacts.id as a bare "id", which the subquery would read as consents.id.
 */
const consentOf = (accountId: string) =>
  sql<
    string | null
  >`(select c.status from consents c where c.account_id = ${accountId} and c.contact_id = "contacts"."id" and c.purpose = 'email_marketing' order by c.recorded_at desc limit 1)`

/** The people of the lists and segments of an audience, with the reason each path admits them or not. */
export async function resolveAudience(tx: Tx, accountId: string, audience: Audience, now: Date): Promise<AudienceResult> {
  const candidates: Candidate[] = []

  if (audience.lists.length > 0) {
    const rows = await tx
      .select({ id: contacts.id, email: contacts.email, deletedAt: contacts.deletedAt, status: listSubscriptions.status, consent: consentOf(accountId) })
      .from(listSubscriptions)
      .innerJoin(contacts, eq(contacts.id, listSubscriptions.contactId))
      .where(
        and(
          eq(listSubscriptions.accountId, accountId),
          inArray(listSubscriptions.listId, audience.lists),
          inArray(listSubscriptions.status, ['subscribed', 'unsubscribed']),
        ),
      )
    for (const r of rows) {
      const reason: ExcludeReason | undefined = r.deletedAt
        ? 'inTrash'
        : !r.email
          ? 'noEmail'
          : r.status === 'unsubscribed'
            ? 'unsubscribed'
            : r.consent !== 'granted'
              ? 'noConsent'
              : undefined
      candidates.push({ contactId: r.id, email: r.email, via: 'list', reason })
    }
  }

  for (const segmentId of audience.segments) {
    const where = await segmentWhere(tx, accountId, segmentId)
    const rows = await tx
      .select({ id: contacts.id, email: contacts.email, deletedAt: contacts.deletedAt, consent: consentOf(accountId) })
      .from(contacts)
      .where(and(eq(contacts.accountId, accountId), where))
    for (const r of rows) {
      const reason: ExcludeReason | undefined = r.deletedAt ? 'inTrash' : !r.email ? 'noEmail' : r.consent !== 'granted' ? 'noConsent' : undefined
      candidates.push({ contactId: r.id, email: r.email, via: 'segment', reason })
    }
  }

  // Addresses that bounced for good: the shared blocklist is read by the system (users never see it).
  const open = [...new Set(candidates.filter(c => !c.reason && c.email).map(c => c.email!.trim().toLowerCase()))]
  const blocked = new Set<string>()
  for (let i = 0; i < open.length; i += CHUNK) {
    const rows = await adminDb
      .select({ email: emailSuppressions.email })
      .from(emailSuppressions)
      .where(inArray(emailSuppressions.email, open.slice(i, i + CHUNK)))
    for (const r of rows) blocked.add(r.email)
  }
  if (blocked.size > 0) for (const c of candidates) if (!c.reason && c.email && blocked.has(c.email.trim().toLowerCase())) c.reason = 'blocked'

  const excludedIds = new Set<string>()
  if (audience.excludeLists.length > 0) {
    const rows = await tx
      .select({ id: listSubscriptions.contactId })
      .from(listSubscriptions)
      .where(
        and(eq(listSubscriptions.accountId, accountId), inArray(listSubscriptions.listId, audience.excludeLists), eq(listSubscriptions.status, 'subscribed')),
      )
    for (const r of rows) excludedIds.add(r.id)
  }
  for (const segmentId of audience.excludeSegments) {
    const where = await segmentWhere(tx, accountId, segmentId)
    const rows = await tx
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(eq(contacts.accountId, accountId), isNull(contacts.deletedAt), where))
    for (const r of rows) excludedIds.add(r.id)
  }

  const result = combineAudience(candidates, excludedIds)
  if (!audience.skipOverAdvice) return result
  // Chosen in the summary: who is over the weekly advice is left out.
  const busy = new Set(
    (
      await overWeeklyAdvice(
        tx,
        accountId,
        result.recipients.map(r => r.contactId),
        now,
      )
    ).map(o => o.contactId),
  )
  return {
    recipients: result.recipients.filter(r => !busy.has(r.contactId)),
    excluded: { ...result.excluded, overAdvice: busy.size },
  }
}
