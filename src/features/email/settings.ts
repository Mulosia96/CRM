import 'server-only'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb, type Tx } from '@/db/client'
import { accounts, emailSettings } from '@/db/schema'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { isImageUrl } from './blocks'
import { DEFAULT_PRIMARY } from './brand'

export type EmailStyle = { senderName: string; replyTo: string; logoUrl: string; primaryColor: string; footerText: string; website: string }

/** Style of the emails of the business; without a saved row, its name and the Studio colour. */
export async function getEmailSettings(tx: Tx, accountId: string): Promise<EmailStyle & { suspended: boolean }> {
  const [row] = await tx.select().from(emailSettings).where(eq(emailSettings.accountId, accountId))
  const [account] = await tx.select({ name: accounts.name }).from(accounts).where(eq(accounts.id, accountId))
  return {
    senderName: row?.senderName || account?.name || '',
    replyTo: row?.replyTo ?? '',
    logoUrl: row?.logoUrl ?? '',
    primaryColor: row?.primaryColor || DEFAULT_PRIMARY,
    footerText: row?.footerText ?? '',
    website: row?.website ?? '',
    suspended: !!row?.suspendedAt,
  }
}

const optionalHttps = z
  .string()
  .trim()
  .max(500)
  .refine(v => v === '' || /^https:\/\/\S+$/.test(v), 'L’indirizzo deve iniziare con https://')
const styleInput = z.object({
  senderName: z.string().trim().min(1, 'Scrivi il nome del mittente').max(80),
  replyTo: z
    .string()
    .trim()
    .max(200)
    .refine(v => v === '' || z.email().safeParse(v).success, 'L’email per le risposte non è valida'),
  logoUrl: z
    .string()
    .trim()
    .max(500)
    .refine(v => v === '' || isImageUrl(v), 'Il logo deve avere un indirizzo https://')
    .optional()
    .default(''),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Scegli un colore'),
  footerText: z.string().trim().max(500).optional().default(''),
  website: optionalHttps.optional().default(''),
})

export async function saveEmailSettingsFor(ctx: ServiceCtx, input: z.input<typeof styleInput>): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'campaigns', 'edit')
  if (denied) return denied
  const parsed = styleInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0].message, 'invalid')
  const v = parsed.data
  const values = {
    senderName: v.senderName,
    replyTo: v.replyTo || null,
    logoUrl: v.logoUrl || null,
    primaryColor: v.primaryColor.toLowerCase(),
    footerText: v.footerText || null,
    website: v.website || null,
    updatedAt: new Date(),
  }
  await withUserDb(ctx.userId, tx =>
    tx
      .insert(emailSettings)
      .values({ accountId: ctx.accountId, ...values })
      .onConflictDoUpdate({ target: emailSettings.accountId, set: values }),
  )
  return ok(null)
}

export type SendingRules = { sendFromHour: number; sendToHour: number; weeklyAdvice: number }

/** When promotional emails leave (Rome hours) and how many a week we advise per person. */
export async function getSendingRules(tx: Tx, accountId: string): Promise<SendingRules> {
  const [row] = await tx.select().from(emailSettings).where(eq(emailSettings.accountId, accountId))
  return { sendFromHour: row?.sendFromHour ?? 8, sendToHour: row?.sendToHour ?? 21, weeklyAdvice: row?.weeklyAdvice ?? 3 }
}

const rulesInput = z
  .object({
    sendFromHour: z.number().int().min(0).max(23),
    sendToHour: z.number().int().min(1).max(24),
    weeklyAdvice: z.number().int().min(1, 'Almeno 1 email a settimana').max(14, 'Al massimo 14 email a settimana'),
  })
  .refine(v => v.sendFromHour < v.sendToHour, 'L’ora di inizio deve venire prima di quella di fine')

/** Same permission as the rest of the email settings (the row is written under the campaigns.edit policy). */
export async function saveSendingRulesFor(ctx: ServiceCtx, input: SendingRules): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'campaigns', 'edit')
  if (denied) return denied
  const parsed = rulesInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0].message, 'invalid')
  const values = { ...parsed.data, updatedAt: new Date() }
  await withUserDb(ctx.userId, tx =>
    tx
      .insert(emailSettings)
      .values({ accountId: ctx.accountId, ...values })
      .onConflictDoUpdate({ target: emailSettings.accountId, set: values }),
  )
  return ok(null)
}
