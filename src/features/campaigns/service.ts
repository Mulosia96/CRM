import 'server-only'
import { and, count, desc, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb, type Tx } from '@/db/client'
import { campaigns, emailMessages, emailTemplates, events, type CampaignKind, type CampaignStatus } from '@/db/schema'
import { emailSchema, type Block, type EmailContent } from '@/features/email/blocks'
import { cleanBlocks } from '@/features/email/sanitize'
import { READY_TEMPLATES } from '@/features/email/templates'
import { requirePermission } from '@/features/members/permissions'
import { isCampaignKind } from './kinds'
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

const nameSchema = z.string().trim().min(1, 'Dai un nome alla campagna').max(120)
const ids = z.array(z.string().uuid()).max(50)
const audienceSchema = z.object({ lists: ids, segments: ids, excludeLists: ids, excludeSegments: ids, skipOverAdvice: z.boolean().optional() })

/** The event of a campaign must belong to the same business (the foreign key alone does not look at the account). */
async function eventExists(tx: Tx, accountId: string, eventId: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(eventId)) return false
  const [e] = await tx
    .select({ id: events.id })
    .from(events)
    .where(and(eq(events.accountId, accountId), eq(events.id, eventId)))
  return !!e
}

export type ContentSource = { templateKey: string } | { templateId: string } | { blank: true }

/** The email of a ready-made template, of a template of the business, or the blank page. */
async function contentFrom(tx: Tx, accountId: string, from: ContentSource): Promise<{ name: string; content: EmailContent } | null> {
  if ('templateKey' in from) {
    const t = READY_TEMPLATES.find(r => r.key === from.templateKey)
    return t ? { name: t.name, content: t.content } : null
  }
  if ('templateId' in from) {
    if (!/^[0-9a-f-]{36}$/i.test(from.templateId)) return null
    const [t] = await tx
      .select()
      .from(emailTemplates)
      .where(and(eq(emailTemplates.accountId, accountId), eq(emailTemplates.id, from.templateId)))
    return t ? { name: t.name, content: { subject: t.subject, blocks: cleanBlocks(t.blocks as Block[]) } } : null
  }
  return { name: 'Nuova campagna', content: BLANK }
}

/**
 * A new draft. From step 1 (tappa 11) it has a kind and no email yet: the email is chosen in step 3.
 * The old way (a template first) still works for the links that pass one.
 */
export async function createCampaignFor(
  ctx: ServiceCtx,
  input: { name?: string; kind?: CampaignKind; eventId?: string; from?: ContentSource },
): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'campaigns', 'edit')
  if (denied) return denied
  if (input.kind !== undefined && !isCampaignKind(input.kind)) return fail('Tipo di campagna non valido', 'invalid')
  if (input.name !== undefined && input.name.trim()) {
    const n = nameSchema.safeParse(input.name)
    if (!n.success) return fail(n.error.issues[0].message, 'invalid')
  }
  return withUserDb(ctx.userId, async tx => {
    if (input.eventId && !(await eventExists(tx, ctx.accountId, input.eventId))) return fail('Evento non trovato', 'not_found')
    const picked = await contentFrom(tx, ctx.accountId, input.from ?? { blank: true })
    if (!picked) return fail('Modello non trovato', 'not_found')
    const kind = input.kind ?? (input.eventId ? 'event' : 'other')
    const [row] = await tx
      .insert(campaigns)
      .values({
        accountId: ctx.accountId,
        name: input.name?.trim() || picked.name,
        kind,
        subject: picked.content.subject,
        preheader: picked.content.preheader ?? null,
        blocks: picked.content.blocks,
        contentChosen: input.from !== undefined,
        eventId: input.eventId ?? null,
        createdBy: ctx.userId,
      })
      .returning({ id: campaigns.id })
    return ok(row)
  })
}

/** Step 3: the email of a draft starts from a template or from the blank page (it replaces what was there). */
export async function chooseContentFor(ctx: ServiceCtx, id: string, from: ContentSource): Promise<ActionResult<EmailContent>> {
  const denied = requirePermission(ctx, 'campaigns', 'edit')
  if (denied) return denied
  const picked = await withUserDb(ctx.userId, tx => contentFrom(tx, ctx.accountId, from))
  if (!picked) return fail('Modello non trovato', 'not_found')
  const content = { ...picked.content, blocks: cleanBlocks(picked.content.blocks) }
  const r = await updateCampaignFor(ctx, id, { content, contentChosen: true })
  return r.ok ? ok(content) : r
}


/** Changes a draft (name, email, audience). Scheduled, sent or cancelled campaigns stay as they are. */
export async function updateCampaignFor(
  ctx: ServiceCtx,
  id: string,
  input: {
    name?: string
    kind?: CampaignKind
    content?: EmailContent
    contentChosen?: boolean
    audience?: CampaignRow['audience']
    eventId?: string | null
    /** Step 4: the time chosen (null = as soon as it is sent). */
    plannedAt?: Date | null
  },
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
  if (input.kind !== undefined) {
    if (!isCampaignKind(input.kind)) return fail('Tipo di campagna non valido', 'invalid')
    set.kind = input.kind
  }
  if (input.contentChosen !== undefined) set.contentChosen = input.contentChosen
  if (input.audience) {
    const a = audienceSchema.safeParse(input.audience)
    if (!a.success) return fail('Pubblico non valido', 'invalid')
    set.audience = a.data
  }
  if (input.eventId !== undefined) set.eventId = input.eventId
  if (input.plannedAt !== undefined) {
    if (input.plannedAt && Number.isNaN(input.plannedAt.getTime())) return fail('Data non valida', 'invalid')
    set.plannedAt = input.plannedAt
  }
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
