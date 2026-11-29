import 'server-only'
import { and, count, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { asMailRole, withUserDb, type Tx } from '@/db/client'
import { accounts, emailMessages, emailSuppressions } from '@/db/schema'
import type { EmailContent } from '@/features/email/blocks'
import { textToHtml } from '@/features/email/single'
import { testAllowlistFromEnv } from '@/features/email/transport'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { getQuote, issueQuoteTx, tellQuote, type QuoteDetail } from './quotes'

// Sending a quote by email (plan tappa 7, Task 6). A service email: no time window and no campaign limits, no
// marketing consent needed, never to a blocked address; the PDF is attached by the worker from the frozen snapshot.

export const QUOTES_PER_DAY = 50

const message = z.object({ text: z.string().trim().min(1, 'Scrivi il messaggio').max(10_000, 'Il messaggio è troppo lungo') })

const businessName = async (tx: Tx, accountId: string) => {
  const [a] = await tx.select({ name: accounts.name, business: accounts.business }).from(accounts).where(eq(accounts.id, accountId))
  return a?.business.legalName || a?.name || ''
}

const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Rome' })

/** What the dialog shows before sending: the address, the subject and a message ready to change. */
export async function quoteEmailDraft(tx: Tx, accountId: string, q: QuoteDetail): Promise<{ to: string | null; subject: string; text: string }> {
  const name = await businessName(tx, accountId)
  const first = q.customer?.split(' ')[0]
  const text = [
    first ? `Buongiorno ${first},` : 'Buongiorno,',
    `le invio in allegato il preventivo${q.title ? ` per “${q.title}”` : ''}${q.validUntil ? `, valido fino al ${day(q.validUntil)}` : ''}.`,
    'Resto a disposizione per qualsiasi domanda.',
    `Cordiali saluti\n${name}`,
  ].join('\n\n')
  return { to: q.customerEmail, subject: `Preventivo ${q.number ?? '(numero dato all’invio)'} – ${name}`, text }
}

/**
 * "Invia al cliente": a draft gets its number and is frozen in the same transaction that queues the email, so a
 * refused email leaves the draft as it was. An issued quote can be sent again, always with the same PDF.
 */
export async function sendQuoteFor(ctx: ServiceCtx, id: string, input: { text: string }): Promise<ActionResult<{ number: string; to: string }>> {
  const denied = requirePermission(ctx, 'sales', 'send')
  if (denied) return denied
  const m = message.safeParse(input)
  if (!m.success) return fail(m.error.issues[0].message, 'invalid')

  return withUserDb(ctx.userId, async tx => {
    const q = await getQuote(tx, ctx.accountId, id)
    if (!q) return fail('Preventivo non trovato', 'not_found')
    if (q.status === 'cancelled' || q.status === 'replaced') return fail('Questo preventivo non vale più: non si invia', 'conflict')
    const to = q.customerEmail?.trim()
    if (!to) return fail('Il cliente non ha un indirizzo email: aggiungilo alla sua scheda', 'invalid')
    const allowlist = testAllowlistFromEnv()
    if (allowlist && !allowlist.has(to.toLowerCase())) return fail('In questa fase di prova le email partono solo verso gli indirizzi di prova', 'invalid')

    // Blocked addresses and the count of the day are read as the mail role (the user's role does not see the queue).
    const refusal = await asMailRole(tx, ctx.accountId, async () => {
      const [blocked] = await tx.select({ email: emailSuppressions.email }).from(emailSuppressions).where(eq(emailSuppressions.email, to.toLowerCase()))
      if (blocked) return 'Questo indirizzo non riceve email: un’email precedente è rimbalzata'
      const [{ n }] = await tx
        .select({ n: count() })
        .from(emailMessages)
        .where(
          and(
            eq(emailMessages.accountId, ctx.accountId),
            eq(emailMessages.kind, 'quote'),
            eq(emailMessages.createdBy, ctx.userId),
            sql`${emailMessages.queuedAt} > now() - interval '1 day'`,
          ),
        )
      return n >= QUOTES_PER_DAY ? `Hai già inviato ${QUOTES_PER_DAY} preventivi oggi: riprova domani` : null
    })
    if (refusal) return fail(refusal, 'invalid')

    let number: string
    if (q.status === 'draft') {
      const issued = await issueQuoteTx(tx, ctx, id, { to })
      if (!issued.ok) return issued
      number = issued.data.number
    } else {
      number = q.number!
      await tellQuote(tx, ctx, q, { op: 'sent', number, to })
    }

    const subject = `Preventivo ${number} – ${await businessName(tx, ctx.accountId)}`
    const body: EmailContent = {
      subject,
      blocks: [
        { id: 'logo', type: 'logo' },
        { id: 'text', type: 'text', html: textToHtml(m.data.text), align: 'left' },
        { id: 'footer', type: 'footer' },
      ],
    }
    await asMailRole(tx, ctx.accountId, () =>
      tx
        .insert(emailMessages)
        .values({ accountId: ctx.accountId, contactId: q.contactId, quoteId: id, toEmail: to, kind: 'quote', subject, body, createdBy: ctx.userId }),
    )
    return ok({ number, to })
  })
}
