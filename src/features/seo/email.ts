import 'server-only'
import { and, count, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { asMailRole, withUserDb } from '@/db/client'
import { accounts, companies, emailMessages, emailSuppressions, seoScans, seoSites } from '@/db/schema'
import type { EmailContent } from '@/features/email/blocks'
import { textToHtml } from '@/features/email/single'
import { testAllowlistFromEnv } from '@/features/email/transport'
import { requirePermission } from '@/features/members/permissions'
import { recordTimeline } from '@/features/timeline/service'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'

// The analysis by email to the customer (tappa 15, Task 4, choice 5A): a one-to-one service email like the quote,
// with the PDF attached by the worker when it leaves (`body.seoScanId`). Never to a blocked address.

export const SEO_EMAILS_PER_DAY = 50

const message = z.object({
  to: z.string().trim().toLowerCase().email('L’indirizzo email non è valido').max(320),
  subject: z.string().trim().min(1, 'Scrivi l’oggetto').max(200, 'L’oggetto è troppo lungo'),
  text: z.string().trim().min(1, 'Scrivi il messaggio').max(10_000, 'Il messaggio è troppo lungo'),
})
export type SeoEmailInput = z.input<typeof message>

/** What the dialog shows: the address of the linked company, a subject and a message ready to change. */
export async function seoEmailDraftFor(ctx: ServiceCtx, siteId: string): Promise<{ to: string; subject: string; text: string } | null> {
  if (requirePermission(ctx, 'seo', 'export')) return null
  return withUserDb(ctx.userId, async tx => {
    const [s] = await tx
      .select({ host: seoSites.host, score: seoSites.lastScore, email: companies.email })
      .from(seoSites)
      .leftJoin(companies, eq(companies.id, seoSites.companyId))
      .where(and(eq(seoSites.accountId, ctx.accountId), eq(seoSites.id, siteId)))
    if (!s || s.score === null) return null
    const [a] = await tx.select({ name: accounts.name, business: accounts.business }).from(accounts).where(eq(accounts.id, ctx.accountId))
    const name = a?.business.legalName || a?.name || ''
    return {
      to: s.email ?? '',
      subject: `Analisi del sito ${s.host} – ${name}`,
      text: [
        'Buongiorno,',
        `le mando in allegato l’analisi del sito ${s.host}: il punteggio è ${s.score} su 100 e trova le cose da sistemare in ordine di importanza, spiegate in parole semplici.`,
        'Se vuole, ne parliamo insieme.',
        `Cordiali saluti\n${name}`,
      ].join('\n\n'),
    }
  })
}

export async function sendSeoReportFor(ctx: ServiceCtx, siteId: string, input: SeoEmailInput): Promise<ActionResult<{ to: string }>> {
  const denied = requirePermission(ctx, 'seo', 'export')
  if (denied) return denied
  const m = message.safeParse(input)
  if (!m.success) return fail(m.error.issues[0].message, 'invalid')
  const to = m.data.to
  const allowlist = testAllowlistFromEnv()
  if (allowlist && !allowlist.has(to)) return fail('In questa fase di prova le email partono solo verso gli indirizzi di prova', 'invalid')

  return withUserDb(ctx.userId, async tx => {
    const [s] = await tx
      .select({ id: seoSites.id, host: seoSites.host, companyId: seoSites.companyId })
      .from(seoSites)
      .where(and(eq(seoSites.accountId, ctx.accountId), eq(seoSites.id, siteId)))
    if (!s) return fail('Sito non trovato', 'not_found')
    const [scan] = await tx
      .select({ id: seoScans.id })
      .from(seoScans)
      .where(and(eq(seoScans.accountId, ctx.accountId), eq(seoScans.siteId, s.id), eq(seoScans.status, 'done')))
      .orderBy(sql`${seoScans.finishedAt} desc`)
      .limit(1)
    if (!scan) return fail('Il sito non ha ancora un’analisi finita da mandare', 'invalid')

    const refusal = await asMailRole(tx, ctx.accountId, async () => {
      const [blocked] = await tx.select({ email: emailSuppressions.email }).from(emailSuppressions).where(eq(emailSuppressions.email, to))
      if (blocked) return 'Questo indirizzo non riceve email: un’email precedente è rimbalzata'
      const [{ n }] = await tx
        .select({ n: count() })
        .from(emailMessages)
        .where(
          and(
            eq(emailMessages.accountId, ctx.accountId),
            eq(emailMessages.createdBy, ctx.userId),
            sql`${emailMessages.body} ? 'seoScanId'`,
            sql`${emailMessages.queuedAt} > now() - interval '1 day'`,
          ),
        )
      return n >= SEO_EMAILS_PER_DAY ? `Hai già mandato ${SEO_EMAILS_PER_DAY} analisi oggi: riprova domani` : null
    })
    if (refusal) return fail(refusal, 'invalid')

    const body: EmailContent & { seoScanId: string; seoSiteId: string } = {
      subject: m.data.subject,
      blocks: [
        { id: 'logo', type: 'logo' },
        { id: 'text', type: 'text', html: textToHtml(m.data.text), align: 'left' },
        { id: 'footer', type: 'footer' },
      ],
      seoScanId: scan.id,
      seoSiteId: s.id,
    }
    await asMailRole(tx, ctx.accountId, () =>
      tx.insert(emailMessages).values({ accountId: ctx.accountId, toEmail: to, kind: 'single', subject: m.data.subject, body, createdBy: ctx.userId }),
    )
    if (s.companyId)
      await recordTimeline(tx, {
        accountId: ctx.accountId,
        entityType: 'company',
        entityId: s.companyId,
        kind: 'email_single',
        actorUserId: ctx.userId,
        data: { subject: m.data.subject, to, seo: s.host },
      })
    return ok({ to })
  })
}
