import 'server-only'
import { and, eq } from 'drizzle-orm'
import { asMailRole, type Tx } from '@/db/client'
import { emailMessages, eventPeople, listSubscriptions, type EventPersonStatus, type SubscriptionStatus } from '@/db/schema'
import type { BulkRecorder } from '@/features/bulk-ops/run'

// When both people are on the same list or event, the stronger state wins: an unsubscription is never lost.
const SUBSCRIPTION_RANK: Record<SubscriptionStatus, number> = { pending: 1, subscribed: 2, unsubscribed: 3 }
const EVENT_RANK: Record<EventPersonStatus, number> = { invited: 1, registered: 2, present: 3 }

/**
 * The email side of a merge (design §5.17): list subscriptions, emails received and event presence go to the
 * kept person. Run as the mail role inside the merge transaction: a role that merges contacts may not edit lists or events.
 * Rows that would clash with one of the kept person (same list, campaign or event) stay on the merged contact.
 */
export async function mergeEmailData(tx: Tx, accountId: string, keepId: string, mergeId: string, rec: BulkRecorder): Promise<void> {
  await asMailRole(tx, accountId, async () => {
    const subsOf = (contactId: string) =>
      tx
        .select({
          id: listSubscriptions.id,
          listId: listSubscriptions.listId,
          status: listSubscriptions.status,
          unsubscribedAt: listSubscriptions.unsubscribedAt,
        })
        .from(listSubscriptions)
        .where(and(eq(listSubscriptions.accountId, accountId), eq(listSubscriptions.contactId, contactId)))
    const keepSubs = new Map((await subsOf(keepId)).map(s => [s.listId, s]))
    for (const o of await subsOf(mergeId)) {
      const k = keepSubs.get(o.listId)
      if (!k) {
        await tx.update(listSubscriptions).set({ contactId: keepId }).where(eq(listSubscriptions.id, o.id))
        rec.updated('list_subscription', o.id, { contactId: mergeId }, { contactId: keepId })
      } else if (SUBSCRIPTION_RANK[o.status] > SUBSCRIPTION_RANK[k.status]) {
        await tx
          .update(listSubscriptions)
          .set({ status: o.status, unsubscribedAt: o.unsubscribedAt ?? k.unsubscribedAt })
          .where(eq(listSubscriptions.id, k.id))
        rec.updated(
          'list_subscription',
          k.id,
          { contactId: keepId, status: k.status, unsubscribedAt: k.unsubscribedAt },
          { contactId: keepId, status: o.status },
        )
      }
    }

    const keepCampaigns = new Set(
      (
        await tx
          .select({ campaignId: emailMessages.campaignId })
          .from(emailMessages)
          .where(and(eq(emailMessages.accountId, accountId), eq(emailMessages.contactId, keepId)))
      ).map(m => m.campaignId),
    )
    const otherMessages = await tx
      .select({ id: emailMessages.id, campaignId: emailMessages.campaignId })
      .from(emailMessages)
      .where(and(eq(emailMessages.accountId, accountId), eq(emailMessages.contactId, mergeId)))
    for (const m of otherMessages) {
      if (m.campaignId && keepCampaigns.has(m.campaignId)) continue
      await tx.update(emailMessages).set({ contactId: keepId }).where(eq(emailMessages.id, m.id))
      rec.updated('email_message', m.id, { contactId: mergeId }, { contactId: keepId })
    }

    const eventsOf = (contactId: string) =>
      tx
        .select({ id: eventPeople.id, eventId: eventPeople.eventId, status: eventPeople.status })
        .from(eventPeople)
        .where(and(eq(eventPeople.accountId, accountId), eq(eventPeople.contactId, contactId)))
    const keepEvents = new Map((await eventsOf(keepId)).map(e => [e.eventId, e]))
    for (const o of await eventsOf(mergeId)) {
      const k = keepEvents.get(o.eventId)
      if (!k) {
        await tx.update(eventPeople).set({ contactId: keepId }).where(eq(eventPeople.id, o.id))
        rec.updated('event_person', o.id, { contactId: mergeId }, { contactId: keepId })
      } else if (EVENT_RANK[o.status] > EVENT_RANK[k.status]) {
        await tx.update(eventPeople).set({ status: o.status }).where(eq(eventPeople.id, k.id))
        rec.updated('event_person', k.id, { contactId: keepId, status: k.status }, { contactId: keepId, status: o.status })
      }
    }
  })
}

/** Undo of one item written by mergeEmailData: a state goes back, or a row goes back to the person it came from. */
export async function undoEmailItem(
  tx: Tx,
  accountId: string,
  item: { entityType: string; entityId: string; before: Record<string, unknown> | null },
  backExists: (contactId: string) => Promise<boolean>,
): Promise<void> {
  const before = item.before ?? {}
  const back = String(before.contactId)
  if (!before.status && !(await backExists(back))) return
  await asMailRole(tx, accountId, async () => {
    if (item.entityType === 'list_subscription') {
      const set = before.status
        ? { status: before.status as SubscriptionStatus, unsubscribedAt: before.unsubscribedAt ? new Date(String(before.unsubscribedAt)) : null }
        : { contactId: back }
      await tx
        .update(listSubscriptions)
        .set(set)
        .where(and(eq(listSubscriptions.accountId, accountId), eq(listSubscriptions.id, item.entityId)))
    } else if (item.entityType === 'email_message') {
      await tx
        .update(emailMessages)
        .set({ contactId: back })
        .where(and(eq(emailMessages.accountId, accountId), eq(emailMessages.id, item.entityId)))
    } else if (item.entityType === 'event_person') {
      await tx
        .update(eventPeople)
        .set(before.status ? { status: before.status as EventPersonStatus } : { contactId: back })
        .where(and(eq(eventPeople.accountId, accountId), eq(eventPeople.id, item.entityId)))
    }
  })
}
