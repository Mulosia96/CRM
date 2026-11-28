import 'server-only'
import { and, eq, sql } from 'drizzle-orm'
import { asMailRole, type Tx } from '@/db/client'
import { automationEnrollments, automationSegmentSeen, automationStepRuns } from '@/db/schema'

export { UNSUBSCRIBED } from './exit'
import { UNSUBSCRIBED } from './exit'

type Row = typeof automationEnrollments.$inferSelect & { steps: number }

/**
 * The automations side of a merge (design §6.5): for each automation the kept person stays with one entry, the one
 * further on, and receives the steps already done by the other, so that no step is done twice. An exit for
 * unsubscription always wins. Run as the mail role inside the merge transaction.
 */
export async function mergeEnrollments(tx: Tx, accountId: string, keepId: string, mergeId: string): Promise<void> {
  await asMailRole(tx, accountId, async () => {
    const of = async (contactId: string): Promise<Row[]> =>
      (
        await tx
          .select({
            row: automationEnrollments,
            steps: sql<number>`(select count(*)::int from automation_step_runs r where r.enrollment_id = ${automationEnrollments.id})`,
          })
          .from(automationEnrollments)
          .where(and(eq(automationEnrollments.accountId, accountId), eq(automationEnrollments.contactId, contactId)))
      ).map(r => ({ ...r.row, steps: r.steps }))
    const keep = await of(keepId)
    for (const o of await of(mergeId)) {
      // The kept entry that clashes: the same entry, or both still inside the same automation.
      const k = keep.find(x => x.automationId === o.automationId && (x.entryKey === o.entryKey || (x.status === 'active' && o.status === 'active')))
      if (!k) {
        await tx.update(automationEnrollments).set({ contactId: keepId }).where(eq(automationEnrollments.id, o.id))
        keep.push({ ...o, contactId: keepId })
        continue
      }
      const unsubscribed = [k, o].find(x => x.status === 'exited' && x.exitReason === UNSUBSCRIBED)
      const further = o.steps > k.steps ? o : k
      // The kept row takes the state of the one further on, or the unsubscription.
      const state = unsubscribed ?? further
      await tx
        .insert(automationStepRuns)
        .select(
          tx
            .select({
              enrollmentId: sql<string>`${k.id}::uuid`.as('enrollment_id'),
              stepId: automationStepRuns.stepId,
              accountId: automationStepRuns.accountId,
              outcome: automationStepRuns.outcome,
              doneAt: automationStepRuns.doneAt,
            })
            .from(automationStepRuns)
            .where(eq(automationStepRuns.enrollmentId, o.id)),
        )
        .onConflictDoNothing()
      await tx
        .update(automationEnrollments)
        .set({
          status: state.status,
          exitReason: state.exitReason,
          finishedAt: state.finishedAt,
          nextStepId: state.nextStepId,
          wakeAt: state.wakeAt,
          claimedAt: null,
          context: { ...o.context, ...k.context },
        })
        .where(eq(automationEnrollments.id, k.id))
      await tx.delete(automationEnrollments).where(eq(automationEnrollments.id, o.id))
    }
    // Who the segments already saw: the kept person counts as seen where either was.
    const seen = await tx
      .select({ automationId: automationSegmentSeen.automationId })
      .from(automationSegmentSeen)
      .where(and(eq(automationSegmentSeen.accountId, accountId), eq(automationSegmentSeen.contactId, mergeId)))
    if (seen.length > 0)
      await tx
        .insert(automationSegmentSeen)
        .values(seen.map(s => ({ automationId: s.automationId, contactId: keepId, accountId })))
        .onConflictDoNothing()
  })
}
