import 'server-only'
import { and, desc, eq } from 'drizzle-orm'
import { withUserDb, type Tx } from '@/db/client'
import { consents, contacts, type ConsentPurpose, type ConsentStatus } from '@/db/schema'
import { recordTimeline } from '@/features/timeline/service'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx, TxCtx } from '@/lib/service-ctx'
import { requirePermission } from '@/features/members/permissions'

export type { ConsentPurpose, ConsentStatus }

export const CONSENT_PURPOSES: ConsentPurpose[] = ['email_marketing', 'loyalty_profiling']

export const PURPOSE_LABEL: Record<ConsentPurpose, string> = {
  email_marketing: 'Email promozionali',
  loyalty_profiling: 'Profilazione per la fedeltà',
}

/** Text recorded with each consent until the account sets its own privacy notice (later stage). */
export const DEFAULT_NOTICE: Record<ConsentPurpose, string> = {
  email_marketing: 'Acconsento a ricevere comunicazioni promozionali via email da questa attività, secondo la sua informativa privacy.',
  loyalty_profiling: 'Acconsento all’uso dei miei acquisti per il programma fedeltà, secondo l’informativa privacy dell’attività.',
}

export type ConsentState = { status: ConsentStatus | 'unknown'; recordedAt: string | null; source: string | null }

/** Adds a consent row inside an existing transaction (also records it in the timeline). */
export async function recordConsent(
  tx: Tx,
  ctx: TxCtx,
  contactId: string,
  purpose: ConsentPurpose,
  status: ConsentStatus,
  source: string,
  noticeText: string,
): Promise<void> {
  await tx.insert(consents).values({ accountId: ctx.accountId, contactId, purpose, status, source, noticeText, recordedBy: ctx.userId })
  await recordTimeline(tx, {
    accountId: ctx.accountId,
    entityType: 'contact',
    entityId: contactId,
    kind: 'consent_changed',
    actorUserId: ctx.userId,
    data: { purpose, purposeLabel: PURPOSE_LABEL[purpose], status, source },
  })
}

export async function recordConsentFor(
  ctx: ServiceCtx,
  contactId: string,
  purpose: ConsentPurpose,
  status: ConsentStatus,
  source: string,
  noticeText: string = DEFAULT_NOTICE[purpose],
): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  if (!CONSENT_PURPOSES.includes(purpose) || (status !== 'granted' && status !== 'revoked')) return fail('Consenso non valido', 'invalid')
  const cleanSource = source.trim()
  if (!cleanSource) return fail('Indica come è stato raccolto il consenso', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const [c] = await tx
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(eq(contacts.accountId, ctx.accountId), eq(contacts.id, contactId)))
    if (!c) return fail('Contatto non trovato', 'not_found')
    await recordConsent(tx, ctx, contactId, purpose, status, cleanSource, noticeText)
    return ok(null)
  })
}

export async function currentConsents(tx: Tx, accountId: string, contactId: string): Promise<Record<ConsentPurpose, ConsentState>> {
  const rows = await tx
    .select({ purpose: consents.purpose, status: consents.status, recordedAt: consents.recordedAt, source: consents.source })
    .from(consents)
    .where(and(eq(consents.accountId, accountId), eq(consents.contactId, contactId)))
    .orderBy(desc(consents.recordedAt))
  const out = Object.fromEntries(CONSENT_PURPOSES.map(p => [p, { status: 'unknown', recordedAt: null, source: null }])) as Record<ConsentPurpose, ConsentState>
  for (const p of CONSENT_PURPOSES) {
    const latest = rows.find(r => r.purpose === p)
    if (latest) out[p] = { status: latest.status, recordedAt: latest.recordedAt.toISOString(), source: latest.source }
  }
  return out
}

/** Latest status of one consent of a person ('unknown' if never recorded). */
export async function currentConsentStatus(tx: Tx, accountId: string, contactId: string, purpose: ConsentPurpose): Promise<ConsentStatus | 'unknown'> {
  const [latest] = await tx
    .select({ status: consents.status })
    .from(consents)
    .where(and(eq(consents.accountId, accountId), eq(consents.contactId, contactId), eq(consents.purpose, purpose)))
    .orderBy(desc(consents.recordedAt))
    .limit(1)
  return latest?.status ?? 'unknown'
}
