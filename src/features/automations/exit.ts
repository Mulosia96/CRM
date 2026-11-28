export const UNSUBSCRIBED = 'Disiscritta'

import { and, eq } from 'drizzle-orm'
import type { Tx } from '@/db/client'
import { automationEnrollments } from '@/db/schema'

/** The person goes out of every automation of the business they are inside (run as the mail role). */
export async function exitAllAutomations(tx: Tx, accountId: string, contactId: string, reason: string, now = new Date()): Promise<number> {
  const rows = await tx
    .update(automationEnrollments)
    .set({ status: 'exited', exitReason: reason, finishedAt: now, claimedAt: null, nextStepId: null })
    .where(and(eq(automationEnrollments.accountId, accountId), eq(automationEnrollments.contactId, contactId), eq(automationEnrollments.status, 'active')))
    .returning({ id: automationEnrollments.id })
  return rows.length
}
