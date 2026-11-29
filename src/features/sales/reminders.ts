import 'server-only'
import { and, asc, desc, eq, isNotNull, isNull, lte, or, sql, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb, type Tx } from '@/db/client'
import { companies, contacts, deals, memberships, reminders } from '@/db/schema'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { addDays, romeDay } from '@/lib/rome-time'
import type { ServiceCtx } from '@/lib/service-ctx'
import { can } from '@/features/members/permissions'

// Reminders (plan tappa 7, Task 7): a thing to do on a day, maybe at an hour, for someone, maybe about a person,
// a company or a deal. Who sees them is decided by the database (reminder policies in src/db/schema/sales.ts).

export type ReminderRow = {
  id: string
  title: string
  dueOn: string
  dueTime: string | null
  doneAt: Date | null
  assignedUserId: string | null
  createdBy: string | null
  contactId: string | null
  companyId: string | null
  dealId: string | null
  /** What it is about: "Anna Rossi", "Rossi srl" or the title of the deal. */
  about: string | null
  aboutHref: string | null
}

const optionalId = z
  .string()
  .uuid()
  .nullish()
  .transform(v => v ?? null)

export const reminderInput = z.object({
  title: z.string().trim().min(1, 'Scrivi cosa c’è da fare').max(200, 'Al massimo 200 caratteri'),
  dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Scegli il giorno'),
  dueTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Ora non valida')
    .nullish()
    .or(z.literal(''))
    .transform(v => v || null),
  assignedUserId: optionalId,
  contactId: optionalId,
  companyId: optionalId,
  dealId: optionalId,
})
export type ReminderInput = z.input<typeof reminderInput>

const select = {
  id: reminders.id,
  title: reminders.title,
  dueOn: reminders.dueOn,
  dueTime: reminders.dueTime,
  doneAt: reminders.doneAt,
  assignedUserId: reminders.assignedUserId,
  createdBy: reminders.createdBy,
  contactId: reminders.contactId,
  companyId: reminders.companyId,
  dealId: reminders.dealId,
  contactName: sql<string | null>`nullif(trim(concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})), '')`,
  companyName: companies.name,
  dealTitle: deals.title,
}

type Raw = { contactName: string | null; companyName: string | null; dealTitle: string | null } & Omit<ReminderRow, 'about' | 'aboutHref'>

function shape({ contactName, companyName, dealTitle, ...r }: Raw): ReminderRow {
  const [about, aboutHref] = r.dealId
    ? [dealTitle, `/trattative/${r.dealId}`]
    : r.contactId
      ? [contactName, `/contatti/${r.contactId}`]
      : r.companyId
        ? [companyName, `/aziende/${r.companyId}`]
        : [null, null]
  return { ...r, about: about ?? null, aboutHref: about ? aboutHref : null }
}

function base(tx: Tx) {
  return tx
    .select(select)
    .from(reminders)
    .leftJoin(contacts, eq(contacts.id, reminders.contactId))
    .leftJoin(companies, eq(companies.id, reminders.companyId))
    .leftJoin(deals, eq(deals.id, reminders.dealId))
}

/** Mine: assigned to me, or made by me for nobody in particular. */
const mine = (userId: string) => or(eq(reminders.assignedUserId, userId), and(isNull(reminders.assignedUserId), eq(reminders.createdBy, userId)))!

export type ReminderView = 'mine' | 'all' | 'done'

export async function listReminders(
  tx: Tx,
  accountId: string,
  userId: string,
  f: { view?: ReminderView; contactId?: string; companyId?: string; dealId?: string } = {},
  limit = 300,
): Promise<ReminderRow[]> {
  const parts: SQL[] = [eq(reminders.accountId, accountId)]
  const view = f.view ?? 'mine'
  parts.push(view === 'done' ? isNotNull(reminders.doneAt) : isNull(reminders.doneAt))
  if (view === 'mine') parts.push(mine(userId))
  if (f.contactId) parts.push(eq(reminders.contactId, f.contactId))
  if (f.companyId) parts.push(eq(reminders.companyId, f.companyId))
  if (f.dealId) parts.push(eq(reminders.dealId, f.dealId))
  const rows = await base(tx)
    .where(and(...parts))
    .orderBy(...(view === 'done' ? [desc(reminders.doneAt)] : [asc(reminders.dueOn), sql`${reminders.dueTime} asc nulls last`, asc(reminders.createdAt)]))
    .limit(limit)
  return rows.map(shape)
}

/** "Da fare oggi": my open reminders of today and the late ones, the late first. */
export async function remindersDue(tx: Tx, accountId: string, userId: string, today = romeDay(new Date())): Promise<ReminderRow[]> {
  const rows = await base(tx)
    .where(and(eq(reminders.accountId, accountId), isNull(reminders.doneAt), lte(reminders.dueOn, today), mine(userId)))
    .orderBy(asc(reminders.dueOn), sql`${reminders.dueTime} asc nulls last`)
    .limit(50)
  return rows.map(shape)
}

/** The links of a reminder must be things the person can see; the assignee a member of the account. */
async function checkLinks(tx: Tx, ctx: ServiceCtx, v: z.output<typeof reminderInput>): Promise<string | null> {
  if ((v.contactId || v.companyId) && !can(ctx.role, 'contacts', 'view')) return 'Il tuo ruolo non vede i contatti'
  if (v.dealId && !can(ctx.role, 'sales', 'view')) return 'Il tuo ruolo non vede le trattative'
  const found = async (table: typeof contacts | typeof companies | typeof deals, id: string) =>
    (
      await tx
        .select({ id: table.id })
        .from(table)
        .where(and(eq(table.accountId, ctx.accountId), eq(table.id, id)))
    ).length > 0
  if (v.contactId && !(await found(contacts, v.contactId))) return 'Persona non trovata'
  if (v.companyId && !(await found(companies, v.companyId))) return 'Azienda non trovata'
  if (v.dealId && !(await found(deals, v.dealId))) return 'Trattativa non trovata'
  if (v.assignedUserId) {
    const [m] = await tx
      .select({ id: memberships.userId })
      .from(memberships)
      .where(and(eq(memberships.accountId, ctx.accountId), eq(memberships.userId, v.assignedUserId)))
    if (!m) return 'Puoi assegnare un promemoria solo a chi lavora con te'
  }
  return null
}

export async function createReminderFor(ctx: ServiceCtx, input: ReminderInput): Promise<ActionResult<{ id: string }>> {
  const parsed = reminderInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Promemoria non valido', 'invalid')
  const v = parsed.data
  return withUserDb(ctx.userId, async tx => {
    const refused = await checkLinks(tx, ctx, v)
    if (refused) return fail(refused, 'invalid')
    const [r] = await tx
      .insert(reminders)
      .values({ accountId: ctx.accountId, ...v, createdBy: ctx.userId })
      .returning({ id: reminders.id })
    return ok({ id: r.id })
  })
}

export async function updateReminderFor(ctx: ServiceCtx, id: string, input: ReminderInput): Promise<ActionResult<null>> {
  const parsed = reminderInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Promemoria non valido', 'invalid')
  const v = parsed.data
  return withUserDb(ctx.userId, async tx => {
    const refused = await checkLinks(tx, ctx, v)
    if (refused) return fail(refused, 'invalid')
    const rows = await tx
      .update(reminders)
      .set({ ...v, updatedAt: new Date() })
      .where(and(eq(reminders.accountId, ctx.accountId), eq(reminders.id, id)))
      .returning({ id: reminders.id })
    return rows.length ? ok(null) : fail('Promemoria non trovato', 'not_found')
  })
}

/** "Fatto" (or undone, to take it back). */
export async function setReminderDoneFor(ctx: ServiceCtx, id: string, done: boolean): Promise<ActionResult<null>> {
  return withUserDb(ctx.userId, async tx => {
    const rows = await tx
      .update(reminders)
      .set({ doneAt: done ? new Date() : null, updatedAt: new Date() })
      .where(and(eq(reminders.accountId, ctx.accountId), eq(reminders.id, id)))
      .returning({ id: reminders.id })
    return rows.length ? ok(null) : fail('Promemoria non trovato', 'not_found')
  })
}

/** "Sposta a domani": tomorrow from today (Rome), also for a reminder late by days. */
export async function postponeReminderFor(ctx: ServiceCtx, id: string, now = new Date()): Promise<ActionResult<{ dueOn: string }>> {
  const dueOn = addDays(romeDay(now), 1)
  return withUserDb(ctx.userId, async tx => {
    const rows = await tx
      .update(reminders)
      .set({ dueOn, updatedAt: new Date() })
      .where(and(eq(reminders.accountId, ctx.accountId), eq(reminders.id, id), isNull(reminders.doneAt)))
      .returning({ id: reminders.id })
    return rows.length ? ok({ dueOn }) : fail('Promemoria non trovato', 'not_found')
  })
}

export async function deleteReminderFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  return withUserDb(ctx.userId, async tx => {
    const rows = await tx
      .delete(reminders)
      .where(and(eq(reminders.accountId, ctx.accountId), eq(reminders.id, id)))
      .returning({ id: reminders.id })
    return rows.length ? ok(null) : fail('Solo chi l’ha scritto o il titolare elimina un promemoria', 'forbidden')
  })
}
