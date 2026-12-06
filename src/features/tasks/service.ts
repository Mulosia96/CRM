import 'server-only'
import { and, asc, desc, eq, gte, inArray, isNull, lt, lte, ne, or, sql, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import { withMailDb, withUserDb, type Tx } from '@/db/client'
import { campaigns, companies, contacts, deals, memberships, notifications, tasks, TASK_PRIORITIES, TASK_STATUSES, type TaskPriority, type TaskStatus } from '@/db/schema'
import { can, requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { addDays, romeDay } from '@/lib/rome-time'
import type { ServiceCtx } from '@/lib/service-ctx'

// Attività del team (plan tappa 10, Task 5): something to do for someone of the team, with a state (da fare, in
// corso, fatta), a priority and maybe a day, about a person, a company, a deal or a campaign. Separate from the
// personal reminders (choice 5B). Who sees and changes what is decided by the database (src/db/schema/tasks.ts).

export const STATUS_LABEL: Record<TaskStatus, string> = { todo: 'Da fare', doing: 'In corso', done: 'Fatta' }
export const PRIORITY_LABEL: Record<TaskPriority, string> = { low: 'Bassa', normal: 'Normale', high: 'Alta' }

export type TaskRow = {
  id: string
  title: string
  description: string | null
  assignedUserId: string | null
  dueOn: string | null
  dueTime: string | null
  priority: TaskPriority
  status: TaskStatus
  position: number
  contactId: string | null
  companyId: string | null
  dealId: string | null
  campaignId: string | null
  automationId: string | null
  createdBy: string | null
  doneAt: Date | null
  createdAt: Date
  /** What it is about, when the role can see it: "Anna Rossi", "Rossi srl", the deal or the campaign. */
  about: string | null
  aboutHref: string | null
}

const optionalId = z
  .string()
  .uuid()
  .nullish()
  .transform(v => v ?? null)

export const taskInput = z.object({
  title: z.string().trim().min(1, 'Scrivi cosa c’è da fare').max(200, 'Al massimo 200 caratteri'),
  description: z
    .string()
    .trim()
    .max(4000, 'La descrizione è troppo lunga')
    .nullish()
    .transform(v => v || null),
  assignedUserId: optionalId,
  dueOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data non valida')
    .nullish()
    .or(z.literal(''))
    .transform(v => v || null),
  dueTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Ora non valida')
    .nullish()
    .or(z.literal(''))
    .transform(v => v || null),
  priority: z.enum(TASK_PRIORITIES).default('normal'),
  status: z.enum(TASK_STATUSES).default('todo'),
  contactId: optionalId,
  companyId: optionalId,
  dealId: optionalId,
  campaignId: optionalId,
})
export type TaskInput = z.input<typeof taskInput>

const select = {
  id: tasks.id,
  title: tasks.title,
  description: tasks.description,
  assignedUserId: tasks.assignedUserId,
  dueOn: tasks.dueOn,
  dueTime: tasks.dueTime,
  priority: tasks.priority,
  status: tasks.status,
  position: tasks.position,
  contactId: tasks.contactId,
  companyId: tasks.companyId,
  dealId: tasks.dealId,
  campaignId: tasks.campaignId,
  automationId: tasks.automationId,
  createdBy: tasks.createdBy,
  doneAt: tasks.doneAt,
  createdAt: tasks.createdAt,
  contactName: sql<string | null>`case when ${contacts.deletedAt} is null then coalesce(nullif(trim(concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})), ''), ${contacts.email}) end`,
  companyName: sql<string | null>`case when ${companies.deletedAt} is null then ${companies.name} end`,
  dealTitle: deals.title,
  campaignName: campaigns.name,
}

type Raw = { contactName: string | null; companyName: string | null; dealTitle: string | null; campaignName: string | null } & Omit<TaskRow, 'about' | 'aboutHref'>

function shape({ contactName, companyName, dealTitle, campaignName, ...r }: Raw): TaskRow {
  const [about, href] = r.dealId
    ? [dealTitle, `/trattative/${r.dealId}`]
    : r.contactId
      ? [contactName, `/contatti/${r.contactId}`]
      : r.companyId
        ? [companyName, `/aziende/${r.companyId}`]
        : r.campaignId
          ? [campaignName, `/campagne/${r.campaignId}`]
          : [null, null]
  return { ...r, about: about ?? null, aboutHref: about ? href : null }
}

function base(tx: Tx) {
  // The joins pass through RLS: a link the role cannot see comes back empty and the task shows no "about".
  return tx
    .select(select)
    .from(tasks)
    .leftJoin(contacts, eq(contacts.id, tasks.contactId))
    .leftJoin(companies, eq(companies.id, tasks.companyId))
    .leftJoin(deals, eq(deals.id, tasks.dealId))
    .leftJoin(campaigns, eq(campaigns.id, tasks.campaignId))
}

export type TaskWho = 'mine' | 'all' | 'nobody'
export type TaskWhen = 'any' | 'late' | 'today' | 'week'
export type TaskFilters = {
  who?: TaskWho
  when?: TaskWhen
  /** open = to do and doing; the board wants all three. */
  status?: 'open' | 'done' | 'all'
  contactId?: string
  companyId?: string
  dealId?: string
  campaignId?: string
}

export function taskWhere(accountId: string, userId: string, f: TaskFilters, today = romeDay(new Date())): SQL {
  const parts: SQL[] = [eq(tasks.accountId, accountId)]
  const status = f.status ?? 'open'
  if (status === 'open') parts.push(ne(tasks.status, 'done'))
  if (status === 'done') parts.push(eq(tasks.status, 'done'))
  if (f.who === 'mine') parts.push(eq(tasks.assignedUserId, userId))
  if (f.who === 'nobody') parts.push(isNull(tasks.assignedUserId))
  if (f.when === 'late') parts.push(lt(tasks.dueOn, today), ne(tasks.status, 'done'))
  if (f.when === 'today') parts.push(eq(tasks.dueOn, today))
  if (f.when === 'week') parts.push(gte(tasks.dueOn, today), lte(tasks.dueOn, addDays(today, 6)))
  if (f.contactId) parts.push(eq(tasks.contactId, f.contactId))
  if (f.companyId) parts.push(eq(tasks.companyId, f.companyId))
  if (f.dealId) parts.push(eq(tasks.dealId, f.dealId))
  if (f.campaignId) parts.push(eq(tasks.campaignId, f.campaignId))
  return and(...parts)!
}

/** Late first, then by day and hour (no day at the end), the high priority first on the same day. */
const ORDER = [
  sql`${tasks.dueOn} asc nulls last`,
  sql`${tasks.dueTime} asc nulls last`,
  sql`case ${tasks.priority} when 'high' then 0 when 'normal' then 1 else 2 end`,
  asc(tasks.position),
  asc(tasks.createdAt),
]

export async function listTasks(tx: Tx, accountId: string, userId: string, f: TaskFilters = {}, limit = 300): Promise<TaskRow[]> {
  const rows = await base(tx)
    .where(taskWhere(accountId, userId, f))
    .orderBy(...((f.status ?? 'open') === 'done' ? [desc(tasks.doneAt)] : ORDER))
    .limit(limit)
  return rows.map(shape)
}

export async function countTasks(tx: Tx, accountId: string, userId: string, f: TaskFilters = {}): Promise<number> {
  const [r] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(tasks)
    .where(taskWhere(accountId, userId, f))
  return r?.n ?? 0
}

/** "Le mie attività" in Inizio: mine still open, due by today or without a day, at most 8. */
export async function myTasksToday(tx: Tx, accountId: string, userId: string, today = romeDay(new Date())): Promise<TaskRow[]> {
  const rows = await base(tx)
    .where(and(eq(tasks.accountId, accountId), eq(tasks.assignedUserId, userId), ne(tasks.status, 'done'), or(lte(tasks.dueOn, today), isNull(tasks.dueOn))))
    .orderBy(...ORDER)
    .limit(8)
  return rows.map(shape)
}

export async function getTask(tx: Tx, accountId: string, id: string): Promise<TaskRow | null> {
  const [row] = await base(tx).where(and(eq(tasks.accountId, accountId), eq(tasks.id, id)))
  return row ? shape(row) : null
}

/** The links must be things of the account the person can see; the assignee a member of the account. */
async function checkLinks(tx: Tx, ctx: ServiceCtx, v: z.output<typeof taskInput>): Promise<string | null> {
  if ((v.contactId || v.companyId) && !can(ctx.role, 'contacts', 'view')) return 'Il tuo ruolo non vede i contatti'
  if (v.dealId && !can(ctx.role, 'sales', 'view')) return 'Il tuo ruolo non vede le trattative'
  if (v.campaignId && !can(ctx.role, 'campaigns', 'view')) return 'Il tuo ruolo non vede le campagne'
  const found = async (table: typeof contacts | typeof companies | typeof deals | typeof campaigns, id: string) =>
    (
      await tx
        .select({ id: table.id })
        .from(table)
        .where(and(eq(table.accountId, ctx.accountId), eq(table.id, id)))
    ).length > 0
  if (v.contactId && !(await found(contacts, v.contactId))) return 'Persona non trovata'
  if (v.companyId && !(await found(companies, v.companyId))) return 'Azienda non trovata'
  if (v.dealId && !(await found(deals, v.dealId))) return 'Trattativa non trovata'
  if (v.campaignId && !(await found(campaigns, v.campaignId))) return 'Campagna non trovata'
  if (v.assignedUserId) {
    const [m] = await tx
      .select({ id: memberships.userId })
      .from(memberships)
      .where(and(eq(memberships.accountId, ctx.accountId), eq(memberships.userId, v.assignedUserId)))
    if (!m) return 'Puoi assegnare un’attività solo a chi lavora con te'
  }
  if (v.dueTime && !v.dueOn) return 'Per l’ora scegli anche il giorno'
  return null
}

/** The notice to the person who receives a task (not to who assigns it to themselves). */
async function noticeAssigned(ctx: ServiceCtx, taskId: string, title: string, to: string | null) {
  if (!to || to === ctx.userId) return
  await withMailDb(ctx.accountId, tx =>
    tx.insert(notifications).values({ accountId: ctx.accountId, userId: to, title: 'Ti è stata assegnata un’attività', body: title, href: `/attivita?apri=${taskId}` }),
  )
}

export async function createTaskFor(ctx: ServiceCtx, input: TaskInput): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'tasks', 'edit')
  if (denied) return denied
  const parsed = taskInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Attività non valida', 'invalid')
  const v = parsed.data
  const r = await withUserDb(ctx.userId, async tx => {
    const refused = await checkLinks(tx, ctx, v)
    if (refused) return fail(refused, 'invalid')
    const [row] = await tx
      .insert(tasks)
      .values({ accountId: ctx.accountId, ...v, createdBy: ctx.userId })
      .returning({ id: tasks.id })
    return ok({ id: row.id })
  })
  if (r.ok) await noticeAssigned(ctx, r.data.id, v.title, v.assignedUserId)
  return r
}

export async function updateTaskFor(ctx: ServiceCtx, id: string, input: TaskInput): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'tasks', 'edit')
  if (denied) return denied
  const parsed = taskInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Attività non valida', 'invalid')
  const v = parsed.data
  let before: string | null = null
  const r = await withUserDb(ctx.userId, async tx => {
    const refused = await checkLinks(tx, ctx, v)
    if (refused) return fail(refused, 'invalid')
    const [old] = await tx
      .select({ assignedUserId: tasks.assignedUserId })
      .from(tasks)
      .where(and(eq(tasks.accountId, ctx.accountId), eq(tasks.id, id)))
    if (!old) return fail('Attività non trovata', 'not_found')
    before = old.assignedUserId
    await tx
      .update(tasks)
      .set(v)
      .where(and(eq(tasks.accountId, ctx.accountId), eq(tasks.id, id)))
    return ok(null)
  })
  if (r.ok && v.assignedUserId !== before) await noticeAssigned(ctx, id, v.title, v.assignedUserId)
  return r
}

/**
 * New state, and the place in the column when moved on the board. Also for who can only view, on the tasks
 * assigned to them (the database refuses the others).
 */
export async function moveTaskFor(ctx: ServiceCtx, id: string, status: TaskStatus, position?: number): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'tasks', 'view')
  if (denied) return denied
  if (!TASK_STATUSES.includes(status)) return fail('Stato non valido', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const rows = await tx
      .update(tasks)
      .set({ status, ...(position !== undefined ? { position: Math.max(0, Math.round(position)) } : {}) })
      .where(and(eq(tasks.accountId, ctx.accountId), eq(tasks.id, id)))
      .returning({ id: tasks.id })
    return rows.length ? ok(null) : fail('Con il tuo ruolo puoi spostare solo le attività assegnate a te', 'forbidden')
  })
}

export async function deleteTaskFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'tasks', 'delete')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const rows = await tx
      .delete(tasks)
      .where(and(eq(tasks.accountId, ctx.accountId), eq(tasks.id, id)))
      .returning({ id: tasks.id })
    return rows.length ? ok(null) : fail('Attività non trovata', 'not_found')
  })
}

/** Several tasks to the same state at once (from the list). */
export async function moveTasksFor(ctx: ServiceCtx, ids: string[], status: TaskStatus): Promise<ActionResult<{ moved: number }>> {
  const denied = requirePermission(ctx, 'tasks', 'view')
  if (denied) return denied
  if (ids.length === 0) return ok({ moved: 0 })
  return withUserDb(ctx.userId, async tx => {
    const rows = await tx
      .update(tasks)
      .set({ status })
      .where(and(eq(tasks.accountId, ctx.accountId), inArray(tasks.id, ids.slice(0, 500))))
      .returning({ id: tasks.id })
    return ok({ moved: rows.length })
  })
}

/** "I tuoi numeri" on the Attività page (plan tappa 12, choice 4A): each person sees their own; the team's are in the reports. */
export async function myTaskNumbers(tx: Tx, accountId: string, userId: string, now = new Date()): Promise<{ open: number; late: number; doneWeek: number }> {
  const today = romeDay(now)
  const [r] = await tx
    .select({
      open: sql<number>`count(*) filter (where ${tasks.status} <> 'done')::int`,
      late: sql<number>`count(*) filter (where ${tasks.status} <> 'done' and ${tasks.dueOn} < ${today})::int`,
      doneWeek: sql<number>`count(*) filter (where ${tasks.status} = 'done' and ${tasks.doneAt} >= ${new Date(now.getTime() - 7 * 86_400_000).toISOString()}::timestamptz)::int`,
    })
    .from(tasks)
    .where(and(eq(tasks.accountId, accountId), eq(tasks.assignedUserId, userId)))
  return r
}
