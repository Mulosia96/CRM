import 'server-only'
import { and, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withMailDb, withUserDb, type Tx } from '@/db/client'
import { automationEmails, automations, campaigns } from '@/db/schema'
import { checkSummaryToken } from '@/features/campaigns/send'
import { getCampaign } from '@/features/campaigns/service'
import type { EmailContent } from '@/features/email/blocks'
import { requirePermission } from '@/features/members/permissions'
import { membersOf, notify, pickRecipients } from '@/features/notifications/service'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { nextIssueAt, scheduleSchema } from './cadence'
import { triggerSchema } from './schema'

// Newsletters at a fixed cadence (design 2026-11-02 §6.6): each issue is a campaign prepared a few days before,
// that leaves only if someone with automations.send approves it through the mandatory summary.

const DAY_MS = 86_400_000

const DEFAULT_ISSUE: EmailContent = {
  subject: 'Le novità di {{attivita}}',
  blocks: [
    { id: 'logo', type: 'logo' },
    { id: 'heading', type: 'heading', text: 'Ciao {{nome}}', align: 'left' },
    { id: 'text', type: 'text', html: '<p>Scrivi qui le novità di questa uscita.</p>', align: 'left' },
    { id: 'footer', type: 'footer' },
  ],
}

export const issueDay = (at: Date) =>
  new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(at)

/** Who hears about the issues: who can prepare them and who can approve them. */
const issuePeople = async (accountId: string) =>
  pickRecipients(await membersOf(accountId), {
    permission: [
      ['campaigns', 'edit'],
      ['automations', 'send'],
    ],
  })

/** The content of a new issue: the last issue, or the model email of the newsletter the first time. */
async function contentForNextIssue(tx: Tx, automationId: string): Promise<EmailContent> {
  const [last] = await tx
    .select({ subject: campaigns.subject, preheader: campaigns.preheader, blocks: campaigns.blocks })
    .from(campaigns)
    .where(eq(campaigns.automationId, automationId))
    .orderBy(desc(campaigns.scheduledAt))
    .limit(1)
  if (last) return { subject: last.subject, preheader: last.preheader ?? undefined, blocks: last.blocks as EmailContent['blocks'] }
  const [model] = await tx
    .select({ subject: automationEmails.subject, preheader: automationEmails.preheader, blocks: automationEmails.blocks })
    .from(automationEmails)
    .where(eq(automationEmails.automationId, automationId))
    .orderBy(automationEmails.createdAt)
    .limit(1)
  return model ? { subject: model.subject, preheader: model.preheader ?? undefined, blocks: model.blocks as EmailContent['blocks'] } : DEFAULT_ISSUE
}

/**
 * `prepareDaysBefore` days before each issue, its draft (a campaign of the newsletter) with the content of the last
 * issue, and a notice to who can prepare or approve it. Once per issue, also with two workers.
 */
export async function prepareIssues(now: Date): Promise<number> {
  const active = await adminDb
    .select()
    .from(automations)
    .where(and(eq(automations.kind, 'newsletter'), eq(automations.status, 'active'), sql`public.account_writable(${automations.accountId})`))
  let created = 0
  for (const a of active) {
    const schedule = scheduleSchema.safeParse(a.schedule)
    const trigger = triggerSchema.safeParse(a.trigger)
    if (!schedule.success || !trigger.success || trigger.data.type !== 'audience') continue
    const issueAt = nextIssueAt(schedule.data, now)
    if (now.getTime() < issueAt.getTime() - schedule.data.prepareDaysBefore * DAY_MS) continue
    const audience = trigger.data
    const id = await withMailDb(a.accountId, async tx => {
      // The automation row is locked: a second worker waits and then finds the issue already there.
      await tx.select({ id: automations.id }).from(automations).where(eq(automations.id, a.id)).for('update')
      const content = await contentForNextIssue(tx, a.id)
      const [c] = await tx
        .insert(campaigns)
        .values({
          accountId: a.accountId,
          automationId: a.id,
          name: `${a.name} · ${issueDay(issueAt)}`,
          status: 'draft',
          subject: content.subject,
          preheader: content.preheader ?? null,
          blocks: content.blocks,
          audience: { lists: audience.lists, segments: audience.segments, excludeLists: [], excludeSegments: [] },
          scheduledAt: issueAt,
          updatedAt: now,
        })
        .onConflictDoNothing()
        .returning({ id: campaigns.id })
      if (!c) return null
      await notify(tx, {
        accountId: a.accountId,
        recipients: await issuePeople(a.accountId),
        title: `Uscita della newsletter “${a.name}” da approvare`,
        body: `Esce il ${issueDay(issueAt)}. Rivedila e approvala entro quell’ora, altrimenti questa uscita salta.`,
        href: `/campagne/${c.id}`,
      })
      return c.id
    })
    if (id) created++
  }
  return created
}

/** At the time of the issue, a draft that nobody approved is skipped (with a notice); an approved one leaves as a campaign. */
export async function skipUnapprovedIssues(now: Date): Promise<number> {
  // A newsletter paused or switched off, or of an account in read-only, sends nothing: its issues due now are skipped.
  await adminDb
    .update(campaigns)
    .set({ status: 'skipped', sendError: 'Il CRM era in sola lettura', updatedAt: now })
    .where(
      and(
        isNotNull(campaigns.automationId),
        inArray(campaigns.status, ['draft', 'scheduled']),
        sql`${campaigns.scheduledAt} <= ${now.toISOString()}::timestamptz`,
        sql`not public.account_writable(${campaigns.accountId})`,
      ),
    )
  await adminDb
    .update(campaigns)
    .set({ status: 'skipped', sendError: 'La newsletter era in pausa o spenta', updatedAt: now })
    .where(
      and(
        isNotNull(campaigns.automationId),
        inArray(campaigns.status, ['draft', 'scheduled']),
        sql`${campaigns.scheduledAt} <= ${now.toISOString()}::timestamptz`,
        sql`exists (select 1 from automations a where a.id = ${campaigns.automationId} and a.status <> 'active')`,
      ),
    )
  const due = await adminDb
    .select({ id: campaigns.id, accountId: campaigns.accountId, name: campaigns.name })
    .from(campaigns)
    .where(and(isNotNull(campaigns.automationId), eq(campaigns.status, 'draft'), sql`${campaigns.scheduledAt} <= ${now.toISOString()}::timestamptz`))
  let skipped = 0
  for (const d of due) {
    await withMailDb(d.accountId, async tx => {
      const rows = await tx
        .update(campaigns)
        .set({ status: 'skipped', sendError: 'Non approvata in tempo', updatedAt: now })
        .where(and(eq(campaigns.id, d.id), eq(campaigns.status, 'draft')))
        .returning({ id: campaigns.id })
      if (rows.length === 0) return
      skipped++
      await notify(tx, {
        accountId: d.accountId,
        recipients: await issuePeople(d.accountId),
        title: `“${d.name}” non è partita`,
        body: 'Nessuno l’ha approvata in tempo. La prossima uscita si prepara da sola.',
        href: `/campagne/${d.id}`,
      })
    })
  }
  return skipped
}

/** Approves an issue from the mandatory summary: it leaves at its time. Needs automations.send. */
export async function approveIssueFor(
  ctx: ServiceCtx,
  campaignId: string,
  summaryToken: string,
  now = new Date(),
): Promise<ActionResult<{ scheduledAt: Date }>> {
  const denied = requirePermission(ctx, 'automations', 'send')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const c = await getCampaign(tx, ctx.accountId, campaignId)
    if (!c || !c.automationId) return fail('Uscita non trovata', 'not_found')
    if (c.status !== 'draft') return fail('Questa uscita è già approvata o non è più da approvare', 'conflict')
    if (!c.scheduledAt || c.scheduledAt.getTime() <= now.getTime()) return fail('L’ora di questa uscita è passata', 'conflict')
    const problem = checkSummaryToken(summaryToken, c, now)
    if (problem) return fail(problem, 'invalid')
    await tx
      .update(campaigns)
      .set({ status: 'scheduled', approvedBy: ctx.userId, approvedAt: now, sentBy: ctx.userId, sendError: null, updatedAt: now })
      .where(eq(campaigns.id, campaignId))
    return ok({ scheduledAt: c.scheduledAt })
  })
}

/** Takes the approval away: the issue goes back to draft (and is skipped if nobody approves it again in time). */
export async function unapproveIssueFor(ctx: ServiceCtx, campaignId: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'automations', 'send')
  if (denied) return denied
  const rows = await withUserDb(ctx.userId, tx =>
    tx
      .update(campaigns)
      .set({ status: 'draft', approvedBy: null, approvedAt: null, updatedAt: new Date() })
      .where(and(eq(campaigns.accountId, ctx.accountId), eq(campaigns.id, campaignId), isNotNull(campaigns.automationId), eq(campaigns.status, 'scheduled')))
      .returning({ id: campaigns.id }),
  )
  return rows.length ? ok(null) : fail('Si toglie l’approvazione solo a un’uscita approvata che non è ancora partita', 'conflict')
}
