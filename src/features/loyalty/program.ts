import 'server-only'
import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb, type Tx } from '@/db/client'
import { loyaltyPrograms, loyaltyRewards } from '@/db/schema'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { DEFAULT_PROGRAM, LEVEL_ORDER, type LoyaltyProgram } from './rules'

const levelRule = z.object({ minOrders: z.number().int().min(0).max(10_000), minSpentCents: z.number().int().min(0).max(100_000_000) })

const programSchema = z
  .object({
    pointsPerEuro: z.number().min(0.01, 'Almeno 0,01 punti per euro').max(100, 'Al massimo 100 punti per euro'),
    rounding: z.enum(['down', 'nearest']),
    welcomeBonus: z.number().int().min(0).max(10_000),
    multipliers: z
      .array(z.object({ weekday: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6)]), factor: z.number().min(1).max(10) }))
      .max(7)
      .refine(m => new Set(m.map(x => x.weekday)).size === m.length, 'Ogni giorno può comparire una volta sola'),
    birthday: z.object({ rewardId: z.string().uuid().nullable(), minDaysSinceSet: z.number().int().min(0).max(365) }),
    levels: z.object({ occasionale: levelRule, abituale: levelRule, fedele: levelRule, vip: levelRule }),
  })
  .refine(
    p => {
      const rules = LEVEL_ORDER.slice(1).map(k => p.levels[k as keyof typeof p.levels])
      return rules.every((r, i) => i === 0 || (r.minOrders > rules[i - 1].minOrders && r.minSpentCents > rules[i - 1].minSpentCents))
    },
    { message: 'Le soglie dei livelli devono crescere da Occasionale a VIP' },
  )

/** Saved rules merged over the defaults, so older saved settings keep working when new fields appear. */
export async function getProgram(tx: Tx, accountId: string): Promise<LoyaltyProgram> {
  const [row] = await tx.select({ settings: loyaltyPrograms.settings }).from(loyaltyPrograms).where(eq(loyaltyPrograms.accountId, accountId))
  if (!row) return DEFAULT_PROGRAM
  const saved = row.settings as Partial<LoyaltyProgram>
  return {
    ...DEFAULT_PROGRAM,
    ...saved,
    birthday: { ...DEFAULT_PROGRAM.birthday, ...saved.birthday },
    levels: { ...DEFAULT_PROGRAM.levels, ...saved.levels },
  }
}

export async function saveProgramFor(ctx: ServiceCtx, p: LoyaltyProgram): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'loyalty_rules', 'edit')
  if (denied) return denied
  const parsed = programSchema.safeParse(p)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Regole non valide', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    if (parsed.data.birthday.rewardId) {
      const [r] = await tx
        .select({ id: loyaltyRewards.id })
        .from(loyaltyRewards)
        .where(and(eq(loyaltyRewards.accountId, ctx.accountId), eq(loyaltyRewards.id, parsed.data.birthday.rewardId)))
      if (!r) return fail('Il premio di compleanno non esiste', 'not_found')
    }
    await tx
      .insert(loyaltyPrograms)
      .values({ accountId: ctx.accountId, settings: parsed.data })
      .onConflictDoUpdate({ target: loyaltyPrograms.accountId, set: { settings: parsed.data, updatedAt: new Date() } })
    return ok(null)
  })
}
