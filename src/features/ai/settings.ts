import 'server-only'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb } from '@/db/client'
import { accounts, type AiSettings } from '@/db/schema'
import { recordAudit } from '@/features/audit/record'
import { requireOwner } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'

// Impostazioni → Assistente IA (plan tappa 9, Task 4): only the owner switches the assistant on or off for the whole
// account and describes the tone of the business, used by every draft.

export const TONE_MAX = 600

export const TONE_EXAMPLES = [
  'Diamo del tu, siamo un B&B familiare: frasi brevi e calde, niente parole difficili.',
  'Diamo del lei, siamo uno studio professionale: tono cortese e preciso, senza esagerare con le promozioni.',
  'Siamo un ristorante giovane: tono allegro, qualche emoji, inviti diretti a prenotare.',
] as const

const input = z.object({ enabled: z.boolean(), tone: z.string().trim().max(TONE_MAX, `Al massimo ${TONE_MAX} caratteri`) })

export async function getAiSettingsFor(ctx: ServiceCtx): Promise<AiSettings> {
  const [a] = await withUserDb(ctx.userId, tx => tx.select({ ai: accounts.ai }).from(accounts).where(eq(accounts.id, ctx.accountId)))
  return { enabled: a?.ai.enabled !== false, tone: a?.ai.tone ?? '' }
}

export async function saveAiSettingsFor(ctx: ServiceCtx, raw: unknown): Promise<ActionResult<AiSettings>> {
  const denied = requireOwner(ctx)
  if (denied) return denied
  const p = input.safeParse(raw)
  if (!p.success) return fail(p.error.issues[0]?.message ?? 'Dati non validi', 'invalid')
  const before = await getAiSettingsFor(ctx)
  const next: AiSettings = { enabled: p.data.enabled, tone: p.data.tone }
  await withUserDb(ctx.userId, async tx => {
    await tx.update(accounts).set({ ai: next }).where(eq(accounts.id, ctx.accountId))
    if (before.enabled !== next.enabled || before.tone !== next.tone)
      await recordAudit(tx, {
        accountId: ctx.accountId,
        actorUserId: ctx.userId,
        action: 'ai_settings_changed',
        details: { enabled: next.enabled, toneChanged: before.tone !== next.tone },
      })
  })
  return ok(next)
}
