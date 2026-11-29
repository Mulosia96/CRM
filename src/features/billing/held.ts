import 'server-only'
import { and, asc, count, eq, lt } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withSiteDb, withUserDb } from '@/db/client'
import { heldSiteRequests, type HeldKind } from '@/db/schema'
import { requireOwner } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { LimitReached } from './limits'
import { accountWritable } from './writable'

// What sites and public forms sent while the account was read-only or over its limit (plan tappa 8, Task 6, Step 4).

export const KEEP_HELD_DAYS = 30

export async function holdRequest(h: {
  accountId: string
  kind: HeldKind
  target: string | null
  siteKeyId: string | null
  body: unknown
  reason: 'read_only' | 'limit'
}) {
  await withSiteDb(h.accountId, tx =>
    tx
      .insert(heldSiteRequests)
      .values({ accountId: h.accountId, kind: h.kind, target: h.target, siteKeyId: h.siteKeyId, body: h.body ?? {}, reason: h.reason }),
  )
}

export type HeldRow = { id: string; kind: HeldKind; receivedAt: Date; reason: 'read_only' | 'limit'; summary: string }

const KIND_LABEL: Record<HeldKind, string> = {
  contact: 'Contatto',
  order: 'Ordine',
  order_update: 'Stato di un ordine',
  enroll: 'Iscrizione ai punti',
  birthday: 'Compleanno',
  form: 'Modulo',
}

function summaryOf(kind: HeldKind, body: unknown): string {
  const b = (body ?? {}) as Record<string, unknown>
  const person = (b.person ?? b) as Record<string, unknown>
  const who = [person.name, person.firstName, person.lastName, person.email, person.phone]
    .filter(v => typeof v === 'string' && v)
    .slice(0, 2)
    .join(', ')
  const extra = kind === 'order' && typeof b.externalId === 'string' ? ` · ordine ${b.externalId}` : ''
  return `${KIND_LABEL[kind]}${who ? `: ${who}` : ''}${extra}`
}

/** For the owner, in Impostazioni → Siti collegati. */
export async function listHeldFor(ctx: ServiceCtx): Promise<{ rows: HeldRow[]; total: number }> {
  if (requireOwner(ctx)) return { rows: [], total: 0 }
  return withUserDb(ctx.userId, async tx => {
    const rows = await tx
      .select()
      .from(heldSiteRequests)
      .where(eq(heldSiteRequests.accountId, ctx.accountId))
      .orderBy(asc(heldSiteRequests.receivedAt))
      .limit(50)
    const [{ n }] = await tx.select({ n: count() }).from(heldSiteRequests).where(eq(heldSiteRequests.accountId, ctx.accountId))
    return { rows: rows.map(r => ({ id: r.id, kind: r.kind, receivedAt: r.receivedAt, reason: r.reason, summary: summaryOf(r.kind, r.body) })), total: n }
  })
}

type Replay = (site: { accountId: string; keyId: string }, target: string | null, body: unknown) => Promise<ActionResult<unknown>>

async function replayer(kind: HeldKind): Promise<Replay> {
  // Imported here: the site services import this file (through http.ts) to put requests aside.
  const contacts = await import('@/features/site-api/contacts')
  const orders = await import('@/features/site-api/orders')
  const loyalty = await import('@/features/site-api/loyalty')
  const forms = await import('@/features/sites/forms')
  switch (kind) {
    case 'contact':
      return (s, _t, b) => contacts.siteUpsertContact(s, b)
    case 'order':
      return (s, _t, b) => orders.siteCreateOrder(s, b)
    case 'order_update':
      return (s, t, b) => orders.siteUpdateOrder(s, t ?? '', b)
    case 'enroll':
      return (s, _t, b) => loyalty.siteEnroll(s, b)
    case 'birthday':
      return (s, _t, b) => loyalty.siteSetBirthday(s, b)
    case 'form':
      return (_s, t, b) => forms.submitForm(t ?? '', b, { replay: true })
  }
}

/**
 * "Importa ora": what was put aside goes in as if the site had sent it now, oldest first, until the plan is full.
 * A request that is wrong in itself (an order already cancelled…) is dropped and counted apart.
 */
export async function importHeldFor(ctx: ServiceCtx): Promise<ActionResult<{ imported: number; refused: number; left: number }>> {
  const denied = requireOwner(ctx)
  if (denied) return denied
  if (!(await accountWritable(ctx.accountId))) return fail('Il CRM è in sola lettura: scegli un piano, poi importa', 'forbidden')
  const rows = await withUserDb(ctx.userId, tx =>
    tx.select().from(heldSiteRequests).where(eq(heldSiteRequests.accountId, ctx.accountId)).orderBy(asc(heldSiteRequests.receivedAt)),
  )
  let imported = 0
  let refused = 0
  let full = false
  for (const r of rows) {
    // A deleted key leaves no trace on the order: the site that sent it is unknown now.
    const site = { accountId: ctx.accountId, keyId: r.siteKeyId as string }
    try {
      const res = await (await replayer(r.kind))(site, r.target, r.body)
      if (res.ok) imported++
      else if (res.code === 'limit_reached') {
        full = true
        break
      } else refused++
    } catch (e) {
      if (e instanceof LimitReached) {
        full = true
        break
      }
      throw e
    }
    await withUserDb(ctx.userId, tx => tx.delete(heldSiteRequests).where(and(eq(heldSiteRequests.accountId, ctx.accountId), eq(heldSiteRequests.id, r.id))))
  }
  const left = rows.length - imported - refused
  if (full && imported === 0) return fail('Non c’è ancora posto nel piano per questi dati', 'limit_reached')
  return ok({ imported, refused, left })
}

/** Deletes one request put aside (the owner does not want it). */
export async function discardHeldFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const denied = requireOwner(ctx)
  if (denied) return denied
  await withUserDb(ctx.userId, tx => tx.delete(heldSiteRequests).where(and(eq(heldSiteRequests.accountId, ctx.accountId), eq(heldSiteRequests.id, id))))
  return ok(null)
}

/** After 30 days what was put aside is deleted (daily work). */
export async function purgeHeld(now: Date): Promise<number> {
  const rows = await adminDb
    .delete(heldSiteRequests)
    .where(lt(heldSiteRequests.receivedAt, new Date(now.getTime() - KEEP_HELD_DAYS * 86_400_000)))
    .returning({ id: heldSiteRequests.id })
  return rows.length
}
