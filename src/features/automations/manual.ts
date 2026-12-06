import 'server-only'
import { and, asc, eq, isNull, sql } from 'drizzle-orm'
import { z } from 'zod'
import { adminDb } from '@/db/admin'
import { withMailDb, withUserDb } from '@/db/client'
import { automationManualJobs, automations, contacts, notifications } from '@/db/schema'
import { accountWritable } from '@/features/billing/writable'
import { contactTextMatch } from '@/features/contacts/service'
import { requirePermission } from '@/features/members/permissions'
import { listWhere, parseListParams } from '@/features/segments/list-filter'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { enroll, type AutomationRow } from './engine'
import { triggerSchema } from './schema'

// "Metti in automazione" (plan tappa 11, Task 4, choice 8B): from the page of a person or a selection of the contacts,
// also everyone of a filter, with no limit. Up to 1,000 people enter now; above, the worker makes them enter in blocks
// and tells who asked when it is done. Only who can switch automations on; only who respects the usual rules enters
// (email, consent for automations that send emails, re-entry).

export const NOW_LIMIT = 1_000
const BLOCK = 500

export type ManualTarget = { contactIds: string[] } | { list: { q?: string; filtro?: string; segmento?: string } }
export type ManualResult = { mode: 'now'; entered: number; skipped: number } | { mode: 'background'; people: number }

const targetSchema = z.union([
  z.object({ contactIds: z.array(z.string().uuid()).min(1).max(200_000) }),
  z.object({ list: z.object({ q: z.string().max(200).optional(), filtro: z.string().max(20_000).optional(), segmento: z.string().max(40).optional() }) }),
])

/** The automations switched on that start by hand, for the menus. */
export async function manualAutomations(ctx: ServiceCtx): Promise<{ id: string; name: string }[]> {
  return withUserDb(ctx.userId, tx =>
    tx
      .select({ id: automations.id, name: automations.name })
      .from(automations)
      .where(and(eq(automations.accountId, ctx.accountId), eq(automations.status, 'active'), sql`${automations.trigger}->>'type' = 'manual'`))
      .orderBy(asc(automations.name)),
  )
}

export async function enrollByHandFor(ctx: ServiceCtx, automationId: string, target: ManualTarget, now = new Date()): Promise<ActionResult<ManualResult>> {
  const denied = requirePermission(ctx, 'automations', 'send')
  if (denied) return denied
  const t = targetSchema.safeParse(target)
  if (!t.success || !z.string().uuid().safeParse(automationId).success) return fail('Richiesta non valida', 'invalid')
  if (!(await accountWritable(ctx.accountId))) return fail('Il CRM è in sola lettura: nessuno entra nelle automazioni', 'forbidden')

  const found = await withUserDb(ctx.userId, async tx => {
    const [a] = await tx
      .select()
      .from(automations)
      .where(and(eq(automations.accountId, ctx.accountId), eq(automations.id, automationId)))
    if (!a) return null
    // The people, as the person asking sees them: the chosen rows, or everyone of the search, filter and segment.
    let ids: string[]
    if ('contactIds' in t.data) {
      const wanted = [...new Set(t.data.contactIds)]
      const rows = await tx
        .select({ id: contacts.id })
        .from(contacts)
        .where(and(eq(contacts.accountId, ctx.accountId), isNull(contacts.deletedAt), sql`${contacts.id} = any(${`{${wanted.join(',')}}`}::uuid[])`))
      ids = rows.map(r => r.id)
    } else {
      const { filter, segmentId } = parseListParams({ filtro: t.data.list.filtro, segmento: t.data.list.segmento })
      const { where, error } = await listWhere(tx, ctx.accountId, 'contact', filter, segmentId, ctx.role)
      if (error) return { a, ids: [] as string[], error }
      const rows = await tx
        .select({ id: contacts.id })
        .from(contacts)
        .where(and(eq(contacts.accountId, ctx.accountId), isNull(contacts.deletedAt), t.data.list.q ? contactTextMatch(t.data.list.q) : undefined, where))
      ids = rows.map(r => r.id)
    }
    return { a, ids, error: undefined }
  })
  if (!found) return fail('Automazione non trovata', 'not_found')
  if (found.error) return fail(found.error, 'invalid')
  const { a, ids } = found
  const trigger = triggerSchema.safeParse(a.trigger)
  if (!trigger.success || trigger.data.type !== 'manual') return fail('Questa automazione non parte a mano', 'invalid')
  if (a.status !== 'active') return fail('Accendi l’automazione prima di metterci delle persone', 'conflict')
  if (ids.length === 0) return fail('Nessuna persona da mettere', 'invalid')

  if (ids.length > NOW_LIMIT) {
    await withUserDb(ctx.userId, tx => tx.insert(automationManualJobs).values({ accountId: ctx.accountId, automationId: a.id, userId: ctx.userId, contactIds: ids }))
    return ok({ mode: 'background', people: ids.length })
  }
  const entered = await withMailDb(ctx.accountId, async tx => {
    let n = 0
    for (const id of ids) if ((await enroll(tx, a as AutomationRow, id, { context: { byHand: true }, now })) === 'entered') n++
    return n
  })
  return ok({ mode: 'now', entered, skipped: ids.length - entered })
}

/** The worker: the next block of each job not finished; a notice to who asked at the end. */
export async function processManualJobs(now = new Date()): Promise<number> {
  const jobs = await adminDb
    .select()
    .from(automationManualJobs)
    // An account in read-only waits, like a pause.
    .where(and(isNull(automationManualJobs.finishedAt), sql`public.account_writable(${automationManualJobs.accountId})`))
    .orderBy(asc(automationManualJobs.createdAt))
    .limit(10)
  let entered = 0
  for (const job of jobs) {
    try {
      entered += await withMailDb(job.accountId, async tx => {
        const [a] = await tx.select().from(automations).where(eq(automations.id, job.automationId))
        const block = job.contactIds.slice(job.done, job.done + BLOCK)
        let n = 0
        // Switched off or paused meanwhile: nobody else enters, and the job ends.
        const stopped = !a || a.status !== 'active'
        if (!stopped) for (const id of block) if ((await enroll(tx, a as AutomationRow, id, { context: { byHand: true }, now })) === 'entered') n++
        const done = stopped ? job.contactIds.length : job.done + block.length
        const finished = done >= job.contactIds.length
        await tx
          .update(automationManualJobs)
          .set({ done, entered: job.entered + n, finishedAt: finished ? now : null })
          .where(eq(automationManualJobs.id, job.id))
        if (finished) {
          const total = job.entered + n
          await tx.insert(notifications).values({
            accountId: job.accountId,
            userId: job.userId,
            title: stopped ? `“${a?.name ?? 'Automazione'}” non è più accesa` : `“${a.name}”: ${total === 1 ? 'è entrata 1 persona' : `sono entrate ${total.toLocaleString('it-IT')} persone`}`,
            body: stopped
              ? `Ne sono entrate ${total.toLocaleString('it-IT')} prima che si fermasse.`
              : `Su ${job.contactIds.length.toLocaleString('it-IT')} scelte: le altre erano già dentro o non rispettavano le regole (email, consenso, rientro).`,
            href: `/automazioni/${job.automationId}/risultati`,
          })
        }
        return n
      })
    } catch (e) {
      console.error(`[automazioni] ingresso a mano non riuscito per ${job.id}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  return entered
}
