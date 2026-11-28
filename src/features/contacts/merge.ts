import 'server-only'
import { and, eq, isNull } from 'drizzle-orm'
import { withUserDb } from '@/db/client'
import { consents, contactCompanies, contacts, entityTags, loyaltyCards, loyaltyLedger, orders, timelineEvents } from '@/db/schema'
import { runBulkOperation } from '@/features/bulk-ops/run'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { personName } from '@/lib/format'
import type { ServiceCtx } from '@/lib/service-ctx'
import { mergeEmailData } from './merge-email'
import { mergeEnrollments } from '@/features/automations/merge'
import { requirePermission } from '@/features/members/permissions'

const FILLABLE = ['firstName', 'lastName', 'email', 'phone', 'birthDate', 'notes'] as const

/**
 * Merges `mergeId` into `keepId`: empty fields of the kept contact are filled, tags,
 * company links, timeline, orders and points move over, and the other contact goes to the trash.
 * Recorded as one operation, so it can be undone.
 */
export async function mergeContactsFor(ctx: ServiceCtx, keepId: string, mergeId: string): Promise<ActionResult<{ operationId: string }>> {
  // Orders, points and the card move with the person: the role must be allowed to change them too.
  const denied = requirePermission(ctx, 'contacts', 'edit') ?? requirePermission(ctx, 'orders', 'edit') ?? requirePermission(ctx, 'loyalty_desk', 'edit')
  if (denied) return denied
  if (keepId === mergeId) return fail('Scegli due contatti diversi', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const live = (id: string) => and(eq(contacts.accountId, ctx.accountId), eq(contacts.id, id), isNull(contacts.deletedAt))
    const [keep] = await tx.select().from(contacts).where(live(keepId))
    const [other] = await tx.select().from(contacts).where(live(mergeId))
    if (!keep || !other) return fail('Contatto non trovato', 'not_found')

    const { operationId } = await runBulkOperation(
      tx,
      ctx,
      'merge',
      `Uniti ${personName(keep) || 'contatto'} e ${personName(other) || 'contatto'}`,
      async rec => {
        // Timeline of the other contact moves to the kept one.
        const moved = await tx
          .update(timelineEvents)
          .set({ entityId: keepId })
          .where(and(eq(timelineEvents.accountId, ctx.accountId), eq(timelineEvents.entityType, 'contact'), eq(timelineEvents.entityId, mergeId)))
          .returning({ id: timelineEvents.id })
        for (const m of moved) rec.updated('timeline_event', m.id, { entityId: mergeId }, { entityId: keepId })

        // Consent history follows the person.
        const movedConsents = await tx
          .update(consents)
          .set({ contactId: keepId })
          .where(and(eq(consents.accountId, ctx.accountId), eq(consents.contactId, mergeId)))
          .returning({ id: consents.id })
        for (const m of movedConsents) rec.updated('consent', m.id, { contactId: mergeId }, { contactId: keepId })

        // Orders and points follow the person; the card too, unless the kept person already has one
        // (then the points of both end up on the kept card).
        const movedOrders = await tx
          .update(orders)
          .set({ contactId: keepId })
          .where(and(eq(orders.accountId, ctx.accountId), eq(orders.contactId, mergeId)))
          .returning({ id: orders.id })
        for (const m of movedOrders) rec.updated('order', m.id, { contactId: mergeId }, { contactId: keepId })
        const movedPoints = await tx
          .update(loyaltyLedger)
          .set({ contactId: keepId })
          .where(and(eq(loyaltyLedger.accountId, ctx.accountId), eq(loyaltyLedger.contactId, mergeId)))
          .returning({ id: loyaltyLedger.id })
        for (const m of movedPoints) rec.updated('loyalty_entry', m.id, { contactId: mergeId }, { contactId: keepId })
        const [keepCard] = await tx.select({ id: loyaltyCards.contactId }).from(loyaltyCards).where(eq(loyaltyCards.contactId, keepId))
        if (!keepCard) {
          const movedCard = await tx
            .update(loyaltyCards)
            .set({ contactId: keepId })
            .where(and(eq(loyaltyCards.accountId, ctx.accountId), eq(loyaltyCards.contactId, mergeId)))
            .returning({ id: loyaltyCards.contactId })
          for (const m of movedCard) rec.updated('loyalty_card', m.id, { contactId: mergeId }, { contactId: keepId })
        }

        // Mailing lists, emails received and events.
        await mergeEmailData(tx, ctx.accountId, keepId, mergeId, rec)
        // Automations: one entry per automation, the one further on (not undone with the merge: steps done stay done).
        await mergeEnrollments(tx, ctx.accountId, keepId, mergeId)

        // Tags the kept contact does not have yet.
        const otherTags = await tx
          .select({ tagId: entityTags.tagId })
          .from(entityTags)
          .where(and(eq(entityTags.accountId, ctx.accountId), eq(entityTags.entityType, 'contact'), eq(entityTags.entityId, mergeId)))
        if (otherTags.length > 0) {
          const added = await tx
            .insert(entityTags)
            .values(otherTags.map(t => ({ accountId: ctx.accountId, tagId: t.tagId, entityType: 'contact' as const, entityId: keepId })))
            .onConflictDoNothing()
            .returning({ tagId: entityTags.tagId })
          for (const a of added) rec.created('entity_tag', keepId, { tagId: a.tagId, entityType: 'contact' })
        }

        // Company links the kept contact does not have yet (never as a second primary).
        const keepHasPrimary = (await tx.select({ p: contactCompanies.isPrimary }).from(contactCompanies).where(eq(contactCompanies.contactId, keepId))).some(
          l => l.p,
        )
        const otherLinks = await tx.select().from(contactCompanies).where(eq(contactCompanies.contactId, mergeId))
        for (const link of otherLinks) {
          const inserted = await tx
            .insert(contactCompanies)
            .values({ accountId: ctx.accountId, contactId: keepId, companyId: link.companyId, role: link.role, isPrimary: link.isPrimary && !keepHasPrimary })
            .onConflictDoNothing()
            .returning({ companyId: contactCompanies.companyId })
          for (const i of inserted) rec.created('contact_company', keepId, { companyId: i.companyId })
        }

        // Empty fields of the kept contact are filled from the other one.
        const fill: Record<string, unknown> = {}
        for (const key of FILLABLE) if (!keep[key] && other[key]) fill[key] = other[key]
        const address = { ...other.address, ...keep.address }
        const custom = { ...other.custom, ...Object.fromEntries(Object.entries(keep.custom).filter(([, v]) => v !== null && v !== '')) }
        const [after] = await tx
          .update(contacts)
          .set({ ...fill, address, custom })
          .where(eq(contacts.id, keepId))
          .returning()
        rec.updated('contact', keepId, keep, after)

        await tx.update(contacts).set({ deletedAt: new Date() }).where(eq(contacts.id, mergeId))
        rec.deleted('contact', mergeId, other)

        const [event] = await tx
          .insert(timelineEvents)
          .values({
            accountId: ctx.accountId,
            entityType: 'contact',
            entityId: keepId,
            kind: 'merged',
            actorUserId: ctx.userId,
            data: { mergedId: mergeId, mergedName: personName(other) || other.email },
          })
          .returning({ id: timelineEvents.id })
        rec.created('timeline_event', event.id, { entityId: keepId })
      },
    )
    return ok({ operationId })
  })
}
