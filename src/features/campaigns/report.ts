import 'server-only'
import { and, eq, isNotNull, sql, type SQL } from 'drizzle-orm'
import { withUserDb, type Tx } from '@/db/client'
import { contacts, emailMessages } from '@/db/schema'
import { toCsv } from '@/features/export/csv'
import { can, requirePermission, type RoleGrant } from '@/features/members/permissions'
import { saveSegmentFor } from '@/features/segments/service'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'

export type CampaignReport = {
  sent: number
  delivered: number
  bounced: number
  opened: number
  clicked: number
  unsubscribed: number
  complained: number
  interrupted: number
  skipped: number
  failed: number
  queued: number
  /** Clicks over delivered (over sent when no delivery notifications arrive, as with the fake mailbox). */
  clickRate: number
  /** Only for roles that see orders (design 2026-11-02 §4.3). */
  sales?: { orders: number; totalCents: number }
}

export type Outcome = 'sent' | 'delivered' | 'opened' | 'clicked' | 'bounced' | 'unsubscribed' | 'complained' | 'skipped' | 'failed' | 'interrupted'

const LEFT = sql`${emailMessages.status} in ('sent','delivered','bounced','complained')`

export const OUTCOME_FILTER: Record<Outcome, SQL> = {
  sent: LEFT,
  delivered: sql`${emailMessages.status} in ('delivered','complained')`,
  opened: sql`${emailMessages.openedAt} is not null`,
  clicked: sql`${emailMessages.firstClickAt} is not null`,
  bounced: sql`${emailMessages.status} = 'bounced'`,
  unsubscribed: sql`${emailMessages.unsubscribedAt} is not null`,
  complained: sql`${emailMessages.status} = 'complained'`,
  skipped: sql`${emailMessages.status} = 'skipped'`,
  failed: sql`${emailMessages.status} = 'failed'`,
  interrupted: sql`${emailMessages.status} = 'interrupted'`,
}

/**
 * Sales generated (design §5.9): a completed order of a person goes to the email that person clicked last in the
 * 7 days before it — a campaign or an automation, one per order. Undefined for roles that do not see orders.
 */
export async function attributedSales(
  tx: Tx,
  accountId: string,
  campaignIds: string[],
  role: RoleGrant,
  automationIds: string[] = [],
): Promise<{ orders: number; totalCents: number } | undefined> {
  if (!can(role, 'orders', 'view')) return undefined
  const all = [...campaignIds, ...automationIds]
  if (all.length === 0) return { orders: 0, totalCents: 0 }
  const ids = sql.join(
    all.map(id => sql`${id}::uuid`),
    sql`, `,
  )
  // Where an email comes from: its automation for the emails of automations, its campaign for the others.
  const source = sql`case when m.kind = 'automation' then m.automation_id else m.campaign_id end`
  const [row] = (await tx.execute<{ orders: number; total: string | null }>(sql`
    select count(*)::int as orders, coalesce(sum(o.total_cents), 0)::bigint as total
    from orders o
    where o.account_id = ${accountId} and o.status = 'completed'
      and o.contact_id in (select m.contact_id from email_messages m where ${source} in (${ids}) and m.last_click_at is not null)
      and (
        -- The click of each email that came before the order: the last one, or the first when the person clicked again
        -- after ordering (otherwise a second visit would take the sale away).
        select x.source from (
          select ${source} as source,
                 case when m.last_click_at <= o.ordered_at then m.last_click_at
                      when m.first_click_at <= o.ordered_at then m.first_click_at end as clicked_at
          from email_messages m
          where m.account_id = ${accountId} and m.contact_id = o.contact_id and ${source} is not null and m.first_click_at is not null
        ) x
        where x.clicked_at >= o.ordered_at - interval '7 days'
        order by x.clicked_at desc limit 1
      ) in (${ids})`)) as unknown as { orders: number; total: string | null }[]
  return { orders: row.orders, totalCents: Number(row.total ?? 0) }
}

export async function campaignReport(tx: Tx, accountId: string, campaignId: string, role: RoleGrant): Promise<CampaignReport> {
  const count = (f: SQL) => sql<number>`count(*) filter (where ${f})::int`
  const [r] = await tx
    .select({
      sent: count(OUTCOME_FILTER.sent),
      delivered: count(OUTCOME_FILTER.delivered),
      bounced: count(OUTCOME_FILTER.bounced),
      opened: count(OUTCOME_FILTER.opened),
      clicked: count(OUTCOME_FILTER.clicked),
      unsubscribed: count(OUTCOME_FILTER.unsubscribed),
      complained: count(OUTCOME_FILTER.complained),
      interrupted: count(OUTCOME_FILTER.interrupted),
      skipped: count(OUTCOME_FILTER.skipped),
      failed: count(OUTCOME_FILTER.failed),
      queued: count(sql`${emailMessages.status} in ('queued','sending')`),
    })
    .from(emailMessages)
    .where(and(eq(emailMessages.accountId, accountId), eq(emailMessages.campaignId, campaignId)))
  const base = r.delivered > 0 ? r.delivered : r.sent
  return { ...r, clickRate: base > 0 ? r.clicked / base : 0, sales: await attributedSales(tx, accountId, [campaignId], role) }
}

export type OutcomePerson = { contactId: string; name: string; email: string }

/** The people behind a number of the report (the list under "Clic", "Rimbalzate"…). */
export async function peopleByOutcome(tx: Tx, accountId: string, campaignId: string, outcome: Outcome, page = 1, pageSize = 100): Promise<OutcomePerson[]> {
  return tx
    .select({
      contactId: contacts.id,
      name: sql<string>`coalesce(nullif(trim(concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})), ''), ${emailMessages.toEmail})`,
      email: emailMessages.toEmail,
    })
    .from(emailMessages)
    .innerJoin(contacts, eq(contacts.id, emailMessages.contactId))
    .where(and(eq(emailMessages.accountId, accountId), eq(emailMessages.campaignId, campaignId), isNotNull(emailMessages.contactId), OUTCOME_FILTER[outcome]))
    .orderBy(contacts.firstName)
    .limit(pageSize)
    .offset((page - 1) * pageSize)
}

/** "Crea un segmento con queste persone": a fixed segment, to write to them again or to look at them later. */
export async function segmentFromOutcomeFor(ctx: ServiceCtx, campaignId: string, outcome: Outcome, name: string): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'campaigns', 'view') ?? requirePermission(ctx, 'segments', 'edit')
  if (denied) return denied
  // the outcome comes from the browser: an unknown one would drop the filter and take everyone
  if (!Object.hasOwn(OUTCOME_FILTER, outcome)) return fail('Esito non valido', 'invalid')
  const people = await withUserDb(ctx.userId, tx => peopleByOutcome(tx, ctx.accountId, campaignId, outcome, 1, 100_000))
  return saveSegmentFor(ctx, { name, objectType: 'contact', kind: 'static', entityIds: people.map(p => p.contactId) })
}

/** Outcome of one email in words, for the export. */
function outcomeLabel(m: { status: string; firstClickAt: Date | null; openedAt: Date | null; unsubscribedAt: Date | null; skipReason: string | null }): string {
  if (m.status === 'bounced') return 'Rimbalzata'
  if (m.status === 'complained') return 'Segnalata come spam'
  if (m.unsubscribedAt) return 'Disiscritta'
  if (m.firstClickAt) return 'Cliccata'
  if (m.openedAt) return 'Aperta'
  if (m.status === 'delivered') return 'Consegnata'
  if (m.status === 'sent') return 'Inviata'
  if (m.status === 'skipped') return `Non partita: ${m.skipReason ?? ''}`.trim()
  if (m.status === 'failed') return 'Non partita: errore'
  if (m.status === 'interrupted') return 'Interrotta'
  return 'In coda'
}

/** "Scarica i destinatari": name, email and outcome of everyone, for Excel. */
export async function recipientsCsvFor(ctx: ServiceCtx, campaignId: string): Promise<ActionResult<{ csv: string }>> {
  const denied = requirePermission(ctx, 'campaigns', 'export')
  if (denied) return denied
  const rows = await withUserDb(ctx.userId, tx =>
    tx
      .select({
        name: sql<string>`coalesce(nullif(trim(concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})), ''), '')`,
        email: emailMessages.toEmail,
        status: emailMessages.status,
        firstClickAt: emailMessages.firstClickAt,
        openedAt: emailMessages.openedAt,
        unsubscribedAt: emailMessages.unsubscribedAt,
        skipReason: emailMessages.skipReason,
      })
      .from(emailMessages)
      .leftJoin(contacts, eq(contacts.id, emailMessages.contactId))
      .where(and(eq(emailMessages.accountId, ctx.accountId), eq(emailMessages.campaignId, campaignId)))
      .orderBy(emailMessages.toEmail),
  )
  if (rows.length === 0) return fail('Nessun destinatario per questa campagna', 'not_found')
  return ok({
    csv: toCsv(
      ['Nome', 'Email', 'Esito'],
      rows.map(r => [r.name, r.email, outcomeLabel(r)]),
    ),
  })
}
