import 'server-only'
import { withUserDb } from '@/db/client'
import { recordAudit } from '@/features/audit/record'
import { ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'

const KINDS = ['campaign', 'automation', 'quote', 'reply'] as const

/** "Bozza dell'assistente usata" in the register (plan tappa 9, Task 11). */
export async function noteDraftUsedFor(ctx: ServiceCtx, kind: string): Promise<ActionResult<null>> {
  if (!(KINDS as readonly string[]).includes(kind)) return ok(null)
  await withUserDb(ctx.userId, tx => recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'ai_draft_used', details: { kind } }))
  return ok(null)
}
