import 'server-only'
import { desc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb, type Tx } from '@/db/client'
import { emailTemplates, type TemplateCategory } from '@/db/schema'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { emailSchema, type EmailContent } from './blocks'
import { cleanBlocks } from './sanitize'

export type SavedTemplate = { id: string; name: string; category: TemplateCategory; content: EmailContent }

/** Templates the business saved from the editor ("Salva come modello"), newest first. */
export async function listTemplates(tx: Tx, accountId: string): Promise<SavedTemplate[]> {
  const rows = await tx.select().from(emailTemplates).where(eq(emailTemplates.accountId, accountId)).orderBy(desc(emailTemplates.createdAt))
  return rows.map(r => ({ id: r.id, name: r.name, category: r.category, content: { subject: r.subject, blocks: r.blocks as EmailContent['blocks'] } }))
}

const input = z.object({
  name: z.string().trim().min(1, 'Dai un nome al modello').max(80),
  category: z.enum(['benvenuto', 'promozione', 'newsletter', 'evento', 'auguri', 'premio', 'altro']),
  content: emailSchema,
})

export async function saveTemplateFor(ctx: ServiceCtx, value: z.input<typeof input>): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'campaigns', 'edit')
  if (denied) return denied
  const parsed = input.safeParse(value)
  if (!parsed.success) return fail(parsed.error.issues[0].message, 'invalid')
  const [row] = await withUserDb(ctx.userId, tx =>
    tx
      .insert(emailTemplates)
      .values({
        accountId: ctx.accountId,
        name: parsed.data.name,
        category: parsed.data.category,
        subject: parsed.data.content.subject,
        blocks: cleanBlocks(parsed.data.content.blocks),
        createdBy: ctx.userId,
      })
      .returning({ id: emailTemplates.id }),
  )
  return ok(row)
}
