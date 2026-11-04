import 'server-only'
import { and, count, eq, isNull, sql } from 'drizzle-orm'
import { z } from 'zod'
import { withMailDb, withUserDb } from '@/db/client'
import { contacts, emailMessages, emailSuppressions } from '@/db/schema'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import type { EmailContent } from './blocks'

const SINGLE_PER_DAY = 50

const input = z.object({
  subject: z.string().trim().min(1, 'Scrivi l’oggetto').max(200, 'L’oggetto è troppo lungo'),
  text: z.string().trim().min(1, 'Scrivi il messaggio').max(10_000, 'Il messaggio è troppo lungo'),
})

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Plain text typed in the dialog → the paragraphs of a text block (a blank line starts a new paragraph). */
export function textToHtml(text: string): string {
  return text
    .split(/\r?\n\s*\r?\n/)
    .map(p => `<p>${escapeHtml(p.trim()).replace(/\r?\n/g, '<br>')}</p>`)
    .join('')
}

/**
 * "Scrivi un'email" from the contact page (design §5.6): a one-to-one message in the style of the business,
 * not promotional, so no consent is needed and there is no unsubscribe link. At most 50 a day for each person.
 */
export async function sendSingleEmailFor(ctx: ServiceCtx, contactId: string, message: { subject: string; text: string }): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  const m = input.safeParse(message)
  if (!m.success) return fail(m.error.issues[0].message, 'invalid')

  const [contact] = await withUserDb(ctx.userId, tx =>
    tx
      .select({ email: contacts.email })
      .from(contacts)
      .where(and(eq(contacts.accountId, ctx.accountId), eq(contacts.id, contactId), isNull(contacts.deletedAt))),
  )
  if (!contact) return fail('Contatto non trovato', 'not_found')
  if (!contact.email) return fail('Questo contatto non ha un indirizzo email', 'invalid')

  // The blocked addresses and the count of the day are read by the mail role: a till role does not see the campaigns.
  const refusal = await withMailDb(ctx.accountId, async tx => {
    const [blocked] = await tx
      .select({ email: emailSuppressions.email })
      .from(emailSuppressions)
      .where(eq(emailSuppressions.email, contact.email!.trim().toLowerCase()))
    if (blocked) return 'Questo indirizzo non riceve email: è rimbalzato'
    const [{ n }] = await tx
      .select({ n: count() })
      .from(emailMessages)
      .where(
        and(
          eq(emailMessages.accountId, ctx.accountId),
          eq(emailMessages.kind, 'single'),
          eq(emailMessages.createdBy, ctx.userId),
          sql`${emailMessages.queuedAt} > now() - interval '1 day'`,
        ),
      )
    return n >= SINGLE_PER_DAY ? `Hai già scritto ${SINGLE_PER_DAY} email oggi: riprova domani` : null
  })
  if (refusal) return fail(refusal, 'invalid')

  const body: EmailContent = {
    subject: m.data.subject,
    blocks: [
      { id: 'logo', type: 'logo' },
      { id: 'text', type: 'text', html: textToHtml(m.data.text), align: 'left' },
      { id: 'footer', type: 'footer' },
    ],
  }
  await withUserDb(ctx.userId, tx =>
    tx.insert(emailMessages).values({ accountId: ctx.accountId, contactId, toEmail: contact.email!, kind: 'single', subject: m.data.subject, body, createdBy: ctx.userId }),
  )
  return ok(null)
}
