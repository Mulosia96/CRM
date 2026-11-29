import 'server-only'
import { and, eq } from 'drizzle-orm'
import { withUserDb, type Tx } from '@/db/client'
import { legalAcceptances, type LegalDocKey } from '@/db/schema'
import { recordAudit } from '@/features/audit/record'
import { requireOwner } from '@/features/members/permissions'
import { ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { LEGAL_VERSIONS } from './documents'

/** The documents whose current version nobody accepted yet for the account (only the owner reads them). */
export async function missingAcceptances(tx: Tx, accountId: string): Promise<LegalDocKey[]> {
  const rows = await tx
    .select({ document: legalAcceptances.document, version: legalAcceptances.version })
    .from(legalAcceptances)
    .where(eq(legalAcceptances.accountId, accountId))
  return (Object.keys(LEGAL_VERSIONS) as LegalDocKey[]).filter(d => !rows.some(r => r.document === d && r.version === LEGAL_VERSIONS[d]))
}

export async function recordAcceptancesTx(tx: Tx, ctx: ServiceCtx, docs: LegalDocKey[], acceptedAt = new Date()) {
  if (docs.length === 0) return
  await tx
    .insert(legalAcceptances)
    .values(docs.map(d => ({ accountId: ctx.accountId, userId: ctx.userId, document: d, version: LEGAL_VERSIONS[d], acceptedAt })))
  await recordAudit(tx, {
    accountId: ctx.accountId,
    actorUserId: ctx.userId,
    action: 'legal_accepted',
    details: Object.fromEntries(docs.map(d => [d, LEGAL_VERSIONS[d]])),
  })
}

/** The owner accepts the current versions (first entry of an account created by Simone, or after a change). */
export async function acceptLegalFor(ctx: ServiceCtx): Promise<ActionResult<null>> {
  const denied = requireOwner(ctx)
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    await recordAcceptancesTx(tx, ctx, await missingAcceptances(tx, ctx.accountId))
    return ok(null)
  })
}

/** Versions accepted at sign up (kept in the user's data until the account exists). */
export function acceptedAtSignUp(meta: unknown): { docs: LegalDocKey[]; at: Date } | null {
  const legal = (meta as { legal?: Record<string, string> } | null)?.legal
  if (!legal) return null
  const docs = (Object.keys(LEGAL_VERSIONS) as LegalDocKey[]).filter(d => legal[d] === LEGAL_VERSIONS[d])
  const at = legal.at ? new Date(legal.at) : new Date()
  return docs.length ? { docs, at: Number.isNaN(at.getTime()) ? new Date() : at } : null
}

export async function hasAccepted(tx: Tx, accountId: string, doc: LegalDocKey) {
  const [r] = await tx
    .select({ id: legalAcceptances.id })
    .from(legalAcceptances)
    .where(and(eq(legalAcceptances.accountId, accountId), eq(legalAcceptances.document, doc), eq(legalAcceptances.version, LEGAL_VERSIONS[doc])))
  return !!r
}
