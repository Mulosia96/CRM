import 'server-only'
import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { z } from 'zod'
import { asMailRole, withUserDb, type Tx } from '@/db/client'
import {
  accounts,
  automationEmails,
  automationEnrollments,
  automations,
  campaigns,
  events,
  forms,
  loyaltyRewards,
  mailingLists,
  memberships,
  segments,
  tags,
  type AutomationKind,
  type AutomationStatus,
  type Modules,
  type Reentry,
} from '@/db/schema'
import { BUILT_MODULES } from '@/features/accounts/modules'
import { listCustomFields } from '@/features/custom-fields/service'
import { getProgram } from '@/features/loyalty/program'
import { recordAudit } from '@/features/audit/record'
import { requirePermission, type RoleGrant } from '@/features/members/permissions'
import { segmentLookup } from '@/features/segments/service'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { emailSchema, type EmailContent } from '@/features/email/blocks'
import { cleanBlocks } from '@/features/email/sanitize'
import { scheduleSchema, type Schedule } from './cadence'
import { removedSteps } from './edit'
import { relocateEnrollments } from './engine'
import { flatten, stepSchema, triggerSchema, validateAutomation, type Step, type ValidationCtx, type ValidationError } from './schema'
import { templateBlocks, templatesForModules, templateTrigger, withEmailIds } from './templates'

export type AutomationRow = typeof automations.$inferSelect
export type AutomationEmailRow = typeof automationEmails.$inferSelect

export type AutomationListRow = {
  id: string
  name: string
  kind: AutomationKind
  status: AutomationStatus
  inside: number
  entered30d: number
  lastEmailAt: Date | null
  updatedAt: Date
}

/** The automations of the account with who is inside now, who entered in 30 days and the last email that left. */
export async function listAutomations(tx: Tx, accountId: string, now = new Date()): Promise<AutomationListRow[]> {
  const since = new Date(now.getTime() - 30 * 86_400_000).toISOString()
  const rows = await tx
    .select({
      id: automations.id,
      name: automations.name,
      kind: automations.kind,
      status: automations.status,
      updatedAt: automations.updatedAt,
      inside: sql<number>`(select count(*)::int from automation_enrollments e where e.automation_id = ${automations.id} and e.status = 'active')`,
      entered30d: sql<number>`(select count(*)::int from automation_enrollments e where e.automation_id = ${automations.id} and e.entered_at >= ${since}::timestamptz)`,
      lastEmailAt: sql<string | null>`greatest(
        (select max(m.sent_at) from email_messages m where m.automation_id = ${automations.id}),
        (select max(c.sent_at) from campaigns c where c.automation_id = ${automations.id}))`,
    })
    .from(automations)
    .where(eq(automations.accountId, accountId))
    .orderBy(desc(automations.updatedAt))
  return rows.map(r => ({ ...r, lastEmailAt: r.lastEmailAt ? new Date(r.lastEmailAt) : null }))
}

export async function getAutomation(tx: Tx, accountId: string, id: string): Promise<{ automation: AutomationRow; emails: AutomationEmailRow[] } | null> {
  const [automation] = await tx
    .select()
    .from(automations)
    .where(and(eq(automations.accountId, accountId), eq(automations.id, id)))
  if (!automation) return null
  const emails = await tx.select().from(automationEmails).where(eq(automationEmails.automationId, id)).orderBy(automationEmails.createdAt)
  return { automation, emails }
}

export async function accountModules(tx: Tx, accountId: string): Promise<Modules> {
  const [a] = await tx.select({ modules: accounts.modules }).from(accounts).where(eq(accounts.id, accountId))
  return (a?.modules ?? {}) as Modules
}

/** What the automation can point to, to check it before saving and switching on. */
export async function validationCtxFor(tx: Tx, accountId: string, automationId: string, role: RoleGrant): Promise<ValidationCtx> {
  const ids = async (q: Promise<{ id: string }[]>) => new Set((await q).map(r => r.id))
  const dateDefs = (await listCustomFields(tx, accountId, 'contact')).filter(d => d.type === 'date')
  return {
    modules: await accountModules(tx, accountId),
    role,
    emails: await ids(tx.select({ id: automationEmails.id }).from(automationEmails).where(eq(automationEmails.automationId, automationId))),
    lists: await ids(tx.select({ id: mailingLists.id }).from(mailingLists).where(eq(mailingLists.accountId, accountId))),
    segments: await ids(
      tx
        .select({ id: segments.id })
        .from(segments)
        .where(and(eq(segments.accountId, accountId), eq(segments.objectType, 'contact'))),
    ),
    tags: await ids(tx.select({ id: tags.id }).from(tags).where(eq(tags.accountId, accountId))),
    forms: await ids(tx.select({ id: forms.id }).from(forms).where(eq(forms.accountId, accountId))),
    rewards: await ids(tx.select({ id: loyaltyRewards.id }).from(loyaltyRewards).where(eq(loyaltyRewards.accountId, accountId))),
    campaigns: await ids(tx.select({ id: campaigns.id }).from(campaigns).where(eq(campaigns.accountId, accountId))),
    dateFields: new Set(dateDefs.map(d => d.key)),
    events: await ids(tx.select({ id: events.id }).from(events).where(eq(events.accountId, accountId))),
    users: new Set((await tx.select({ id: memberships.userId }).from(memberships).where(eq(memberships.accountId, accountId))).map(r => r.id)),
    compile: {
      objectType: 'contact',
      accountId,
      defs: await listCustomFields(tx, accountId, 'contact'),
      segments: await segmentLookup(tx, accountId),
      loyalty: await getProgram(tx, accountId),
      role,
    },
  }
}

const nameSchema = z.string().trim().min(1, 'Scrivi un nome').max(120, 'Al massimo 120 caratteri')

const DEFAULT_SCHEDULE: Schedule = { every: 'week', weekday: 2, time: '10:00', prepareDaysBefore: 3 }
const BLANK: Record<AutomationKind, { name: string; trigger: Record<string, unknown> }> = {
  sequence: { name: 'Nuova sequenza', trigger: { type: 'audience', lists: [], segments: [] } },
  newsletter: { name: 'Nuova newsletter', trigger: { type: 'audience', lists: [], segments: [] } },
  trigger: { name: 'Nuova automazione', trigger: { type: 'birthday', daysBefore: 0 } },
}

/** A new automation, always a draft: from a ready-made template (steps and emails copied) or from zero. */
export async function createAutomationFor(
  ctx: ServiceCtx,
  from: { templateKey: string; listId?: string } | { blank: AutomationKind },
): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'automations', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    if ('blank' in from) {
      const b = BLANK[from.blank]
      if (!b) return fail('Tipo non valido', 'invalid')
      const [a] = await tx
        .insert(automations)
        .values({
          accountId: ctx.accountId,
          name: b.name,
          kind: from.blank,
          trigger: b.trigger,
          schedule: from.blank === 'newsletter' ? DEFAULT_SCHEDULE : null,
          createdBy: ctx.userId,
        })
        .returning({ id: automations.id })
      return ok({ id: a.id })
    }
    const modules = await accountModules(tx, ctx.accountId)
    const t = templatesForModules(modules, BUILT_MODULES.has('sales')).find(x => x.key === from.templateKey)
    if (!t) return fail('Modello non disponibile', 'not_found')
    if (t.needs === 'list') {
      const [list] = from.listId
        ? await tx
            .select({ id: mailingLists.id })
            .from(mailingLists)
            .where(and(eq(mailingLists.accountId, ctx.accountId), eq(mailingLists.id, from.listId)))
        : []
      if (!list) return fail('Scegli la lista da cui parte', 'invalid')
    }
    const [a] = await tx
      .insert(automations)
      .values({
        accountId: ctx.accountId,
        name: t.name,
        kind: t.kind,
        trigger: templateTrigger(t, { listId: from.listId }),
        reentry: t.reentry,
        reentryDays: t.reentryDays ?? null,
        templateKey: t.key,
        createdBy: ctx.userId,
      })
      .returning({ id: automations.id })
    const ids: Record<string, string> = {}
    for (const e of t.emails) {
      const [row] = await tx
        .insert(automationEmails)
        .values({
          accountId: ctx.accountId,
          automationId: a.id,
          name: e.name,
          subject: e.subject,
          preheader: e.preheader ?? null,
          blocks: templateBlocks(e),
        })
        .returning({ id: automationEmails.id })
      ids[e.key] = row.id
    }
    await tx
      .update(automations)
      .set({ steps: withEmailIds(t.steps, ids) })
      .where(eq(automations.id, a.id))
    return ok({ id: a.id })
  })
}

/** A copy as a draft, with its own emails. */
export async function duplicateAutomationFor(ctx: ServiceCtx, id: string): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'automations', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const found = await getAutomation(tx, ctx.accountId, id)
    if (!found) return fail('Automazione non trovata', 'not_found')
    const { automation: src, emails } = found
    const [a] = await tx
      .insert(automations)
      .values({
        accountId: ctx.accountId,
        name: `Copia di ${src.name}`.slice(0, 120),
        kind: src.kind,
        trigger: src.trigger,
        reentry: src.reentry,
        reentryDays: src.reentryDays,
        schedule: src.schedule,
        templateKey: src.templateKey,
        createdBy: ctx.userId,
      })
      .returning({ id: automations.id })
    const ids: Record<string, string> = {}
    for (const e of emails) {
      const [row] = await tx
        .insert(automationEmails)
        .values({ accountId: ctx.accountId, automationId: a.id, name: e.name, subject: e.subject, preheader: e.preheader, blocks: e.blocks })
        .returning({ id: automationEmails.id })
      ids[e.id] = row.id
    }
    await tx
      .update(automations)
      .set({ steps: withEmailIds(src.steps as Step[], ids) })
      .where(eq(automations.id, a.id))
    return ok({ id: a.id })
  })
}

export async function renameAutomationFor(ctx: ServiceCtx, id: string, name: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'automations', 'edit')
  if (denied) return denied
  const n = nameSchema.safeParse(name)
  if (!n.success) return fail(n.error.issues[0].message, 'invalid')
  const rows = await withUserDb(ctx.userId, tx =>
    tx
      .update(automations)
      .set({ name: n.data, updatedAt: new Date() })
      .where(and(eq(automations.accountId, ctx.accountId), eq(automations.id, id)))
      .returning({ id: automations.id }),
  )
  return rows.length ? ok(null) : fail('Automazione non trovata', 'not_found')
}

/** Deletes a draft or a switched off automation; the emails already sent stay in the reports. */
export async function deleteAutomationFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'automations', 'delete')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const [a] = await tx
      .select({ status: automations.status })
      .from(automations)
      .where(and(eq(automations.accountId, ctx.accountId), eq(automations.id, id)))
    if (!a) return fail('Automazione non trovata', 'not_found')
    if (a.status === 'active' || a.status === 'paused') return fail('Spegnila prima di cancellarla', 'conflict')
    await tx.delete(automations).where(eq(automations.id, id))
    return ok(null)
  })
}

/** Ready-made templates the account can use (the sales one waits for the sales part). */
export async function templatesFor(tx: Tx, accountId: string) {
  return templatesForModules(await accountModules(tx, accountId), BUILT_MODULES.has('sales'))
}

/** How many people wait on each step right now (for the flow of an active automation). */
export async function peopleOnSteps(tx: Tx, automationId: string, steps: Step[]): Promise<Record<string, number>> {
  const rows = await tx
    .select({ step: automationEnrollments.nextStepId, n: sql<number>`count(*)::int` })
    .from(automationEnrollments)
    .where(and(eq(automationEnrollments.automationId, automationId), eq(automationEnrollments.status, 'active')))
    .groupBy(automationEnrollments.nextStepId)
  const known = new Set(flatten(steps).map(s => s.id))
  return Object.fromEntries(rows.filter(r => r.step && known.has(r.step)).map(r => [r.step!, r.n]))
}

export type SaveInput = {
  trigger: unknown
  steps: unknown
  reentry: Reentry
  reentryDays: number | null
  schedule?: unknown
}

/**
 * Saves the start and the steps. A draft is saved also with problems still to fix (they come back to show them on
 * the steps); an active or paused automation only when everything holds, and who waits on a step that was taken
 * away moves to the next one (the steps already done stay done).
 */
export async function saveAutomationFor(ctx: ServiceCtx, id: string, input: SaveInput): Promise<ActionResult<{ errors: ValidationError[]; moved: number }>> {
  const denied = requirePermission(ctx, 'automations', 'edit')
  if (denied) return denied
  const trigger = triggerSchema.safeParse(input.trigger)
  const steps = z.array(stepSchema).safeParse(input.steps)
  if (!trigger.success) return fail('La partenza non è completa', 'invalid')
  if (!steps.success) return fail('Uno dei passi non è completo', 'invalid')
  if (!['never', 'yearly', 'every'].includes(input.reentry)) return fail('Scegli quando una persona può rientrare', 'invalid')
  const reentryDays = input.reentry === 'every' ? Math.max(1, Math.min(730, Math.round(input.reentryDays ?? 30))) : null
  let schedule: Schedule | null = null
  return withUserDb(ctx.userId, async tx => {
    const found = await getAutomation(tx, ctx.accountId, id)
    if (!found) return fail('Automazione non trovata', 'not_found')
    const a = found.automation
    if (a.kind === 'newsletter') {
      const s = scheduleSchema.safeParse(input.schedule)
      if (!s.success) return fail('Scegli quando esce la newsletter', 'invalid')
      schedule = s.data
    }
    const check = validateAutomation({ kind: a.kind, trigger: trigger.data, steps: steps.data }, await validationCtxFor(tx, ctx.accountId, id, ctx.role))
    const errors = check.ok ? [] : check.errors
    const live = a.status === 'active' || a.status === 'paused'
    if (live && errors.length > 0) return fail(`Non salvata: ${errors[0].message}`, 'invalid')
    await tx
      .update(automations)
      .set({
        trigger: trigger.data,
        steps: steps.data,
        reentry: input.reentry,
        reentryDays,
        schedule,
        version: live ? a.version + 1 : a.version,
        updatedAt: new Date(),
      })
      .where(eq(automations.id, id))
    const moved = live ? await asMailRole(tx, ctx.accountId, () => relocateEnrollments(tx, id, a.steps as Step[], steps.data)) : 0
    // The schema saved stays in the register: what an active automation did, and when, can be read again.
    if (live)
      await recordAudit(tx, {
        accountId: ctx.accountId,
        actorUserId: ctx.userId,
        action: 'automation_changed',
        entityType: 'automation',
        entityId: id,
        details: { name: a.name, version: a.version + 1, trigger: trigger.data, steps: steps.data, moved },
      })
    return ok({ errors, moved })
  })
}

/** How many people wait on the steps a change would take away (said before saving an active automation). */
export async function waitingOnRemoved(tx: Tx, automationId: string, oldSteps: Step[], newSteps: Step[]): Promise<number> {
  const gone = removedSteps(oldSteps, newSteps)
  if (gone.length === 0) return 0
  const [{ n }] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(automationEnrollments)
    .where(
      and(eq(automationEnrollments.automationId, automationId), eq(automationEnrollments.status, 'active'), inArray(automationEnrollments.nextStepId, gone)),
    )
  return n
}

export async function waitingOnRemovedFor(ctx: ServiceCtx, id: string, newSteps: Step[]): Promise<ActionResult<{ people: number }>> {
  const denied = requirePermission(ctx, 'automations', 'view')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const found = await getAutomation(tx, ctx.accountId, id)
    if (!found) return fail('Automazione non trovata', 'not_found')
    return ok({ people: await waitingOnRemoved(tx, id, found.automation.steps as Step[], newSteps) })
  })
}

/** A new email of the automation, from a simple starting point; it is then written in the block editor. */
export async function createAutomationEmailFor(ctx: ServiceCtx, automationId: string): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'automations', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const found = await getAutomation(tx, ctx.accountId, automationId)
    if (!found) return fail('Automazione non trovata', 'not_found')
    const [e] = await tx
      .insert(automationEmails)
      .values({
        accountId: ctx.accountId,
        automationId,
        name: `Email ${found.emails.length + 1}`,
        subject: 'Un messaggio da {{attivita}}',
        blocks: templateBlocks({ key: 'x', name: 'x', subject: 'x', heading: 'Ciao {{nome}}', paragraphs: ['Scrivi qui il tuo messaggio.'] }),
      })
      .returning({ id: automationEmails.id })
    return ok({ id: e.id })
  })
}

export async function saveAutomationEmailFor(ctx: ServiceCtx, emailId: string, input: { name: string; content: EmailContent }): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'automations', 'edit')
  if (denied) return denied
  const n = nameSchema.safeParse(input.name)
  if (!n.success) return fail(n.error.issues[0].message, 'invalid')
  const c = emailSchema.safeParse(input.content)
  if (!c.success) return fail(c.error.issues[0].message, 'invalid')
  const rows = await withUserDb(ctx.userId, tx =>
    tx
      .update(automationEmails)
      .set({ name: n.data, subject: c.data.subject, preheader: c.data.preheader || null, blocks: cleanBlocks(c.data.blocks), updatedAt: new Date() })
      .where(and(eq(automationEmails.accountId, ctx.accountId), eq(automationEmails.id, emailId)))
      .returning({ id: automationEmails.id }),
  )
  return rows.length ? ok(null) : fail('Email non trovata', 'not_found')
}

/** An email no step uses any more can be deleted. */
export async function deleteAutomationEmailFor(ctx: ServiceCtx, emailId: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'automations', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const [e] = await tx
      .select({ automationId: automationEmails.automationId })
      .from(automationEmails)
      .where(and(eq(automationEmails.accountId, ctx.accountId), eq(automationEmails.id, emailId)))
    if (!e) return fail('Email non trovata', 'not_found')
    const [a] = await tx.select({ steps: automations.steps }).from(automations).where(eq(automations.id, e.automationId))
    if (flatten((a?.steps ?? []) as Step[]).some(s => s.type === 'email' && s.emailId === emailId))
      return fail('Un passo usa ancora questa email: toglilo prima', 'conflict')
    await tx.delete(automationEmails).where(eq(automationEmails.id, emailId))
    return ok(null)
  })
}
