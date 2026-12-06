import 'server-only'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb, type Tx } from '@/db/client'
import { userPreferences, type ThemeChoice } from '@/db/schema'
import { fail, ok, type ActionResult } from '@/lib/action-result'

export type { ThemeChoice }
export type Preferences = { theme: ThemeChoice; navCollapsed: boolean; morningEmail: boolean; socialEmail: boolean }

/** Studio is dark by default (design 2026-11-02 §3.1); everyone can change it. */
export const DEFAULT_PREFERENCES: Preferences = { theme: 'dark', navCollapsed: false, morningEmail: true, socialEmail: true }

export async function getPreferences(tx: Tx, userId: string): Promise<Preferences> {
  const [row] = await tx
    .select({ theme: userPreferences.theme, navCollapsed: userPreferences.navCollapsed, morningEmail: userPreferences.morningEmail, socialEmail: userPreferences.socialEmail })
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
  return row ?? DEFAULT_PREFERENCES
}

const patchSchema = z.object({ theme: z.enum(['dark', 'light', 'system']).optional(), navCollapsed: z.boolean().optional(), morningEmail: z.boolean().optional(), socialEmail: z.boolean().optional() }).strict()

export async function savePreferencesFor(ctx: { userId: string }, patch: Partial<Preferences>): Promise<ActionResult<null>> {
  const parsed = patchSchema.safeParse(patch)
  if (!parsed.success) return fail('Preferenza non valida', 'invalid')
  const values = parsed.data
  return withUserDb(ctx.userId, async tx => {
    await tx
      .insert(userPreferences)
      .values({ ...DEFAULT_PREFERENCES, ...values, userId: ctx.userId })
      .onConflictDoUpdate({ target: userPreferences.userId, set: { ...values, updatedAt: new Date() } })
    return ok(null)
  })
}
