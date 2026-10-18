import 'server-only'
import { and, eq } from 'drizzle-orm'
import { withSiteDb } from '@/db/client'
import { orders } from '@/db/schema'
import { cancelOrderWithPointsTx, completeOrderWithPointsTx, placeOrderTx } from '@/features/orders/with-loyalty'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { findOrCreatePerson, siteCtx, SITE_SOURCE, type Site } from './contacts'
import { firstIssue, siteOrderBody, updateOrderBody } from './schemas'

export type SiteOrderResult = { orderId: string; created: boolean; pointsSpent: number; pointsExpected: number }

/** Two identical requests at the same moment: the second hits the unique (account, externalId) index. */
function isDuplicateExternalId(e: unknown): boolean {
  const err = e as { code?: string; constraint_name?: string; cause?: { code?: string; constraint_name?: string } }
  const pg = err.cause ?? err
  return pg.code === '23505' && (pg.constraint_name ?? '').includes('external')
}

/**
 * Order sent by a site. Sites retry: the same externalId always answers with the first order,
 * untouched (created: false), also when two requests arrive together.
 */
export async function siteCreateOrder(site: Site, body: unknown): Promise<ActionResult<SiteOrderResult>> {
  const parsed = siteOrderBody.safeParse(body)
  if (!parsed.success) return fail(firstIssue(parsed.error), 'invalid')
  const { externalId, person, orderedAt, status, lines, notes, loyalty } = parsed.data
  const attempt = () =>
    withSiteDb(site.accountId, async tx => {
      const { contactId } = await findOrCreatePerson(tx, site, person)
      const r = await placeOrderTx(tx, siteCtx(site), {
        contactId,
        channel: 'sito',
        orderedAt: orderedAt ? new Date(orderedAt) : undefined,
        lines,
        notes,
        status: status ?? 'pending',
        externalId,
        siteKeyId: site.keyId,
        loyalty: loyalty && { ...loyalty, consentSource: SITE_SOURCE },
      })
      if (!r.ok) return r
      return ok({ orderId: r.data.id, created: r.data.created, pointsSpent: r.data.pointsSpent, pointsExpected: r.data.pointsExpected })
    })
  try {
    return await attempt()
  } catch (e) {
    if (!isDuplicateExternalId(e)) throw e
    return attempt()
  }
}

/** The site says the order was picked up (points credited) or cancelled (points spent come back). */
export async function siteUpdateOrder(site: Site, externalId: string, body: unknown): Promise<ActionResult<{ status: 'completed' | 'cancelled' }>> {
  const parsed = updateOrderBody.safeParse(body)
  if (!parsed.success) return fail(firstIssue(parsed.error), 'invalid')
  const wanted = parsed.data.status
  return withSiteDb(site.accountId, async tx => {
    const [o] = await tx
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.accountId, site.accountId), eq(orders.externalId, externalId.trim())))
    if (!o) return fail('Ordine non trovato', 'not_found')
    const ctx = siteCtx(site)
    if (wanted === 'completed') {
      const r = await completeOrderWithPointsTx(tx, ctx, o.id)
      if (r === 'cancelled') return fail('L’ordine è stato annullato', 'conflict')
    } else {
      const r = await cancelOrderWithPointsTx(tx, ctx, o.id)
      if (r === 'refused') return fail('Un ordine completato non si può annullare', 'conflict')
    }
    return ok({ status: wanted })
  })
}
