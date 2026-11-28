import 'server-only'
import { and, count, desc, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb, type Tx } from '@/db/client'
import { campaigns, emailMessages, emailTemplates, events, type CampaignStatus } from '@/db/schema'
import { emailSchema, type Block, type EmailContent } from '@/features/email/blocks'
import { cleanBlocks } from '@/features/email/sanitize'
import { READY_TEMPLATES } from '@/features/email/templates'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'

export type CampaignRow = typeof campaigns.$inferSelect

const BLANK: EmailContent = {
  subject: 'Novità da {{attivita}}',
  blocks: [
    { id: 'logo', type: 'logo' },
    { id: 'heading', type: 'heading', text: 'Ciao {{nome}}', align: 'left' },
    { id: 'text', type: 'text', html: '<p>Scrivi qui il tuo messaggio.</p>', align: 'left' },
    { id: 'footer', type: 'footer' },
  ],
}

export async function getCampaign(tx: Tx, accountId: string, id: string): Promise<CampaignRow | null> {
  const [row] = await tx
    .select()
    .from(campaigns)
    .where(and(eq(campaigns.accountId, accountId), eq(campaigns.id, id)))
  return row ?? null
}

export async function listCampaigns(tx: Tx, accountId: string): Promise<CampaignRow[]> {
  return tx.select().from(campaigns).where(eq(campaigns.accountId, accountId)).orderBy(desc(campaigns.updatedAt))
}

/** The email of a campaign, as the editor and the sending read it. */
export function contentOf(c: Pick<CampaignRow, 'subject' | 'preheader' | 'blocks'>): EmailContent {
  return { subject: c.subject, preheader: c.preheader ?? undefined, blocks: c.blocks as Block[] }
}

/** The event of a campaign must belong to the same business (the foreign key alone does not look at the account). */
async function eventExists(tx: Tx, accountId: string, eventId: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(eventId)) return false
  const [e] = await tx
    .select({ id: events.id })
    .from(events)
    .where(and(eq(events.accountId, accountId), eq(events.id, eventId)))
  return !!e
}

/** A new draft: from a ready-made template, from a template saved by the business, or empty. */
export async function createCampaignFor(
  ctx: ServiceCtx,
  input: { name?: string; eventId?: string; from: { templateKey: string } | { templateId: string } | { blank: true } },
): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'campaigns', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    if (input.eventId && !(await eventExists(tx, ctx.accountId, input.eventId))) return fail('Evento non trovato', 'not_found')
    let name = 'Nuova campagna'
    let content = BLANK
    if ('templateKey' in input.from) {
      const t = READY_TEMPLATES.find(r => r.key === (input.from as { templateKey: string }).templateKey)
      if (!t) return fail('Modello non trovato', 'not_found')
      name = t.name
      content = t.content
    } else if ('templateId' in input.from) {
      const [t] = await tx
        .select()
        .from(emailTemplates)
        .where(and(eq(emailTemplates.accountId, ctx.accountId), eq(emailTemplates.id, input.from.templateId)))
      if (!t) return fail('Modello non trovato', 'not_found')
      name = t.name
      content = { subject: t.subject, blocks: cleanBlocks(t.blocks as Block[]) }
    }
    const [row] = await tx
      .insert(campaigns)
      .values({
        accountId: ctx.accountId,
        name: input.name?.trim() || name,
        subject: content.subject,
        preheader: content.preheader ?? null,
        blocks: content.blocks,
        eventId: input.eventId ?? null,
        createdBy: ctx.userId,
      })
      .returning({ id: campaigns.id })
    return ok(row)
  })
}

const nameSchema = z.string().trim().min(1, 'Dai un nome alla campagna').max(120)

/** Changes a draft (name, email, audience). Scheduled, sent or cancelled campaigns stay as they are. */
export async function updateCampaignFor(
  ctx: ServiceCtx,
  id: string,
  input: { name?: string; content?: EmailContent; audience?: CampaignRow['audience']; eventId?: string | null },
): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'campaigns', 'edit')
  if (denied) return denied
  const set: Partial<typeof campaigns.$inferInsert> = { updatedAt: new Date() }
  if (input.name !== undefined) {
    const n = nameSchema.safeParse(input.name)
    if (!n.success) return fail(n.error.issues[0].message, 'invalid')
    set.name = n.data
  }
  if (input.content) {
    const c = emailSchema.safeParse(input.content)
    if (!c.success) return fail(c.error.issues[0].message, 'invalid')
    set.subject = c.data.subject
    set.preheader = c.data.preheader || null
    set.blocks = cleanBlocks(c.data.blocks)
  }
  if (input.audience) set.audience = input.audience
  if (input.eventId !== undefined) set.eventId = input.eventId
  return withUserDb(ctx.userId, async tx => {
    const current = await getCampaign(tx, ctx.accountId, id)
    if (!current) return fail('Campagna non trovata', 'not_found')
    // Changing an approved issue of a newsletter takes the approval away: it must be approved again.
    const approvedIssue = !!current.automationId && current.status === 'scheduled'
    if (current.status !== 'draft' && !approvedIssue) return fail('Si può cambiare solo una bozza', 'conflict')
    if (approvedIssue) Object.assign(set, { status: 'draft', approvedBy: null, approvedAt: null })
    if (input.eventId && !(await eventExists(tx, ctx.accountId, input.eventId))) return fail('Evento non trovato', 'not_found')
    await tx.update(campaigns).set(set).where(eq(campaigns.id, id))
    return ok(null)
  })
}

/** Leaves out of a draft (or puts back) who is over the weekly advice of promotional emails. */
export async function setSkipOverAdviceFor(ctx: ServiceCtx, id: string, skip: boolean): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'campaigns', 'edit')
  if (denied) return denied
  const current = await withUserDb(ctx.userId, tx => getCampaign(tx, ctx.accountId, id))
  if (!current) return fail('Campagna non trovata', 'not_found')
  return updateCampaignFor(ctx, id, { audience: { ...current.audience, skipOverAdvice: skip } })
}

export async function deleteCampaignFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'campaigns', 'delete')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const current = await getCampaign(tx, ctx.accountId, id)
    if (!current) return fail('Campagna non trovata', 'not_found')
    if (!(['draft', 'cancelled'] as CampaignStatus[]).includes(current.status)) return fail('Si cancella solo una bozza', 'conflict')
    await tx.delete(campaigns).where(eq(campaigns.id, id))
    return ok(null)
  })
}

const TESTS_PER_HOUR = 10

/** "Mandami una prova": the email to the person who asks, with the example values, before "[Prova]". */
export async function sendTestEmailFor(ctx: ServiceCtx, toEmail: string, content: EmailContent): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'campaigns', 'edit')
  if (denied) return denied
  const c = emailSchema.safeParse(content)
  if (!c.success) return fail(c.error.issues[0].message, 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const [{ n }] = await tx
      .select({ n: count() })
      .from(emailMessages)
      .where(
        and(
          eq(emailMessages.accountId, ctx.accountId),
          eq(emailMessages.kind, 'test'),
          eq(emailMessages.createdBy, ctx.userId),
          sql`${emailMessages.queuedAt} > now() - interval '1 hour'`,
        ),
      )
    if (n >= TESTS_PER_HOUR) return fail('Hai mandato molte prove nell’ultima ora: riprova più tardi', 'invalid')
    const body = { ...c.data, blocks: cleanBlocks(c.data.blocks) }
    await tx.insert(emailMessages).values({
      accountId: ctx.accountId,
      toEmail,
      kind: 'test',
      subject: `[Prova] ${c.data.subject}`,
      body,
      createdBy: ctx.userId,
    })
    return ok(null)
  })
}
