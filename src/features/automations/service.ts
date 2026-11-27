import 'server-only'
import { and, desc, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb, type Tx } from '@/db/client'
import {
  accounts,
  automationEmails,
  automationEnrollments,
  automations,
  campaigns,
  forms,
  loyaltyRewards,
  mailingLists,
  segments,
  tags,
  type AutomationKind,
  type AutomationStatus,
  type Modules,
} from '@/db/schema'
import { BUILT_MODULES } from '@/features/accounts/modules'
import { listCustomFields } from '@/features/custom-fields/service'
import { getProgram } from '@/features/loyalty/program'
import { requirePermission, type RoleGrant } from '@/features/members/permissions'
import { segmentLookup } from '@/features/segments/service'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import type { Schedule } from './cadence'
import { flatten, type Step, type ValidationCtx } from './schema'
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
