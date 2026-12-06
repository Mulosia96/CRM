import 'server-only'
import { and, count, eq, isNull } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb } from '@/db/client'
import { accounts, companies, contacts } from '@/db/schema'
import { recordAudit } from '@/features/audit/record'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { STAGE_RULES, STAGES, type Stage, type StageRules } from './stages'

// Contatti → Fasi (plan tappa 10, Task 3): how many people and companies are in each stage, and the automatic moves.

export type StageCounts = Record<Stage, { contacts: number; companies: number }>

export async function stageOverviewFor(ctx: ServiceCtx): Promise<{ counts: StageCounts; rules: StageRules }> {
  return withUserDb(ctx.userId, async tx => {
    const [people, firms, [acc]] = await Promise.all([
      tx
        .select({ stage: contacts.stage, n: count() })
        .from(contacts)
        .where(and(eq(contacts.accountId, ctx.accountId), isNull(contacts.deletedAt)))
        .groupBy(contacts.stage),
      tx
        .select({ stage: companies.stage, n: count() })
        .from(companies)
        .where(and(eq(companies.accountId, ctx.accountId), isNull(companies.deletedAt)))
        .groupBy(companies.stage),
      tx.select({ rules: accounts.stageRules }).from(accounts).where(eq(accounts.id, ctx.accountId)),
    ])
    const counts = Object.fromEntries(STAGES.map(s => [s, { contacts: 0, companies: 0 }])) as StageCounts
    for (const r of people) counts[r.stage].contacts = r.n
    for (const r of firms) counts[r.stage].companies = r.n
    return { counts, rules: acc?.rules ?? {} }
  })
}

const rulesInput = z.object(Object.fromEntries(STAGE_RULES.map(r => [r, z.boolean()])) as Record<(typeof STAGE_RULES)[number], z.ZodBoolean>)

/** The automatic moves on or off; only who changes the settings. */
export async function saveStageRulesFor(ctx: ServiceCtx, raw: unknown): Promise<ActionResult<StageRules>> {
  const denied = requirePermission(ctx, 'settings', 'edit')
  if (denied) return denied
  const p = rulesInput.safeParse(raw)
  if (!p.success) return fail('Dati non validi', 'invalid')
  await withUserDb(ctx.userId, async tx => {
    await tx.update(accounts).set({ stageRules: p.data }).where(eq(accounts.id, ctx.accountId))
    await recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'stage_rules_changed', details: p.data })
  })
  return ok(p.data)
}
