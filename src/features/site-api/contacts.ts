import 'server-only'
import type { Stage } from '@/features/stages/stages'
import { assertRoom } from '@/features/billing/limits'
import { and, asc, desc, eq, isNull } from 'drizzle-orm'
import { withSiteDb, type Tx } from '@/db/client'
import { consents, contacts } from '@/db/schema'
import { DEFAULT_NOTICE, recordConsent, type ConsentPurpose } from '@/features/gdpr/consents'
import { recordTimeline } from '@/features/timeline/service'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { TxCtx } from '@/lib/service-ctx'
import { firstIssue, upsertContactBody, type CleanPerson } from './schemas'

/** The connected site making the request (from its key). */
export type Site = { accountId: string; keyId: string }

/** Sites act without a user: no author on what they write, the timeline says "sito". */
export const siteCtx = (site: Pick<Site, 'accountId'>): TxCtx => ({ accountId: site.accountId, userId: null })

export const SITE_SOURCE = 'Sito'

function names(p: CleanPerson): { firstName: string | null; lastName: string | null } {
  if (p.firstName || p.lastName) return { firstName: p.firstName ?? null, lastName: p.lastName ?? null }
  if (!p.name) return { firstName: null, lastName: null }
  // Same split as the import: first word is the first name, the rest the last name.
  const [first, ...rest] = p.name.split(/\s+/)
  return { firstName: first, lastName: rest.join(' ') || null }
}

/** Looks up a person (not in the trash) by email, then by phone; both already normalized. */
export async function findPerson(tx: Tx, accountId: string, q: { email?: string; phone?: string }) {
  for (const [column, value] of [
    [contacts.email, q.email],
    [contacts.phone, q.phone],
  ] as const) {
    if (!value) continue
    const [row] = await tx
      .select({ id: contacts.id, firstName: contacts.firstName, lastName: contacts.lastName, email: contacts.email, phone: contacts.phone })
      .from(contacts)
      .where(and(eq(contacts.accountId, accountId), eq(column, value), isNull(contacts.deletedAt)))
      .orderBy(asc(contacts.createdAt))
      .limit(1)
    if (row) return row
  }
  return null
}

/**
 * The person a site talks about: found by email or phone, otherwise created with source "site".
 * When found, only empty fields are filled in: what the business wrote is never overwritten.
 */
export async function findOrCreatePerson(
  tx: Tx,
  site: Pick<Site, 'accountId'>,
  p: CleanPerson,
  source: 'site' | 'form' = 'site',
  stage: Stage = 'lead',
): Promise<{ contactId: string; created: boolean }> {
  const { firstName, lastName } = names(p)
  const found = await findPerson(tx, site.accountId, p)
  if (found) {
    const fill = {
      ...(!found.firstName && firstName ? { firstName } : {}),
      ...(!found.lastName && lastName ? { lastName } : {}),
      ...(!found.email && p.email ? { email: p.email } : {}),
      ...(!found.phone && p.phone ? { phone: p.phone } : {}),
    }
    if (Object.keys(fill).length > 0) {
      await tx.update(contacts).set(fill).where(eq(contacts.id, found.id))
      await recordTimeline(tx, {
        accountId: site.accountId,
        entityType: 'contact',
        entityId: found.id,
        kind: 'updated',
        actorUserId: null,
        data: { source: 'sito' },
      })
    }
    return { contactId: found.id, created: false }
  }
  // Over the plan limit the whole request is put aside (plan tappa 8, Task 6): nothing of it is written.
  await assertRoom(site.accountId, 'contacts')
  const [row] = await tx
    .insert(contacts)
    .values({ accountId: site.accountId, firstName, lastName, email: p.email ?? null, phone: p.phone ?? null, source, stage, createdBy: null })
    .returning({ id: contacts.id })
  await recordTimeline(tx, { accountId: site.accountId, entityType: 'contact', entityId: row.id, kind: 'created', actorUserId: null, data: { source: 'sito' } })
  return { contactId: row.id, created: true }
}

/** A consent given on the site is recorded once; a revocation already on file is never overwritten (as in the import). */
export async function grantFromSite(
  tx: Tx,
  site: Pick<Site, 'accountId'>,
  contactId: string,
  purpose: ConsentPurpose,
  noticeText?: string,
  source = SITE_SOURCE,
) {
  const [latest] = await tx
    .select({ status: consents.status })
    .from(consents)
    .where(and(eq(consents.accountId, site.accountId), eq(consents.contactId, contactId), eq(consents.purpose, purpose)))
    .orderBy(desc(consents.recordedAt))
    .limit(1)
  if (latest) return
  await recordConsent(tx, siteCtx(site), contactId, purpose, 'granted', source, noticeText || DEFAULT_NOTICE[purpose])
}

export async function siteUpsertContact(site: Site, body: unknown): Promise<ActionResult<{ contactId: string; created: boolean }>> {
  const parsed = upsertContactBody.safeParse(body)
  if (!parsed.success) return fail(firstIssue(parsed.error), 'invalid')
  const { consents: given, consentText, ...person } = parsed.data
  return withSiteDb(site.accountId, async tx => {
    const r = await findOrCreatePerson(tx, site, person)
    for (const purpose of ['email_marketing', 'loyalty_profiling'] as const) {
      if (given?.[purpose]) await grantFromSite(tx, site, r.contactId, purpose, consentText)
    }
    return ok(r)
  })
}
