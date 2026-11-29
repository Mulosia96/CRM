import 'server-only'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb, type Tx } from '@/db/client'
import { accounts, type BusinessData } from '@/db/schema'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { requirePermission } from '@/features/members/permissions'
import { recordAudit } from '@/features/audit/record'

// The data of the business printed on quotes (plan tappa 7, Task 5): name, VAT number, address, IBAN, conditions.

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform(v => v || undefined)

export const businessInput = z.object({
  legalName: text(160),
  vatNumber: text(20).refine(v => !v || /^[A-Z]{0,2}\d{11}$/.test(v.replace(/\s/g, '')), 'La partita IVA ha 11 cifre'),
  taxCode: text(20).refine(v => !v || /^[A-Z0-9]{11,16}$/i.test(v.replace(/\s/g, '')), 'Controlla il codice fiscale'),
  street: text(200),
  zip: text(10),
  city: text(100),
  province: text(2).transform(v => v?.toUpperCase()),
  phone: text(40),
  email: z
    .string()
    .trim()
    .max(254)
    .optional()
    .transform(v => v || undefined)
    .refine(v => !v || z.string().email().safeParse(v).success, 'Controlla l’email'),
  iban: text(40).transform(v => v?.replace(/\s/g, '').toUpperCase()),
  quoteTerms: text(4000),
  quoteValidityDays: z.coerce.number().int().min(1, 'Almeno un giorno').max(365, 'Al massimo un anno').optional(),
})
export type BusinessInput = z.input<typeof businessInput>

export async function getBusiness(tx: Tx, accountId: string): Promise<BusinessData> {
  const [a] = await tx.select({ business: accounts.business }).from(accounts).where(eq(accounts.id, accountId))
  return a?.business ?? {}
}

export async function saveBusinessFor(ctx: ServiceCtx, input: BusinessInput): Promise<ActionResult<BusinessData>> {
  const denied = requirePermission(ctx, 'settings', 'edit')
  if (denied) return denied
  const parsed = businessInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Dati non validi', 'invalid')
  const data = Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined)) as BusinessData
  return withUserDb(ctx.userId, async tx => {
    await tx.update(accounts).set({ business: data }).where(eq(accounts.id, ctx.accountId))
    await recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'business_changed' })
    return ok(data)
  })
}
