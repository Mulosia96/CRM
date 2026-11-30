import { and, eq } from 'drizzle-orm'
import { beforeEach, describe, expect, test } from 'vitest'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { automations, campaigns, contacts, eventPeople, listSubscriptions } from '@/db/schema'
import { createContactFor } from '@/features/contacts/service'
import { createEventFor, inviteToEventFor, quickAddPersonFor, setEventListFor, setEventPersonFor } from '@/features/events/service'
import { automationsUsing, linksOf, tagUses } from '@/features/links/service'
import { createListFor, deleteListFor, subscribeFor } from '@/features/mailing-lists/service'
import { grantFor } from '@/features/members/permissions'
import { addToStaticSegmentFor, deleteSegmentFor, saveSegmentFor } from '@/features/segments/service'
import { createTagFor } from '@/features/tags/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

// Plan tappa 10, Task 7: "Collegato a", the warning before a delete, lists and events.

let ctx: ServiceCtx
const modules = { loyalty: true, orders: true, sales: true, campaigns: true, events: true }
const scope = (c = ctx) => ({ accountId: c.accountId, role: c.role, modules })

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
})

async function automation(name: string, status: 'active' | 'paused', trigger: Record<string, unknown>, steps: unknown[] = []) {
  const [a] = await adminDb
    .insert(automations)
    .values({ accountId: ctx.accountId, name, kind: 'trigger', status, trigger, steps, createdBy: ctx.userId } as typeof automations.$inferInsert)
    .returning({ id: automations.id })
  return a.id
}

async function person(firstName: string, consent: boolean) {
  const r = await createContactFor(ctx, { firstName, email: `${firstName.toLowerCase()}@example.com`, ...(consent ? { consentEmail: { source: 'A voce' } } : {}) })
  if (!r.ok) throw new Error(r.error)
  return r.data.id
}

describe('collegato a', () => {
  test('a segment shows the campaigns and the automations that use it, and is not deleted while an automation is on', async () => {
    const seg = await saveSegmentFor(ctx, { name: 'Clienti', objectType: 'contact', kind: 'static' })
    if (!seg.ok) throw new Error(seg.error)
    const auto = await automation('Benvenuto clienti', 'active', { type: 'segment_entered', segmentId: seg.data.id })
    await adminDb.insert(campaigns).values({
      accountId: ctx.accountId,
      name: 'Saldi',
      subject: 'Saldi',
      blocks: [],
      audience: { lists: [], segments: [], excludeLists: [], excludeSegments: [seg.data.id] },
    } as typeof campaigns.$inferInsert)
    const links = await withUserDb(ctx.userId, tx => linksOf(tx, scope(), 'segment', seg.data.id))
    expect(links).toEqual([
      { title: 'Campagne', items: [expect.objectContaining({ label: 'Saldi', note: 'bozza' })] },
      { title: 'Automazioni', items: [{ label: 'Benvenuto clienti', href: `/automazioni/${auto}`, note: 'accesa' }] },
    ])
    const blocked = await deleteSegmentFor(ctx, seg.data.id)
    expect(blocked).toMatchObject({ ok: false, code: 'conflict' })
    expect(!blocked.ok && blocked.error).toContain('Benvenuto clienti')
    await adminDb.update(automations).set({ status: 'paused' }).where(eq(automations.id, auto))
    expect((await deleteSegmentFor(ctx, seg.data.id)).ok).toBe(true)
  })

  test('a list used by an automation step, also inside a branch, is not deleted; the automation shows what it uses', async () => {
    const list = await createListFor(ctx, { name: 'Newsletter' })
    const tag = await createTagFor(ctx, { name: 'VIP', color: 'amber' })
    if (!list.ok || !tag.ok) throw new Error('setup')
    const auto = await automation('Promo VIP', 'active', { type: 'tag_added', tagId: tag.data.id }, [
      { id: 'b', type: 'branch', condition: { match: 'all', conditions: [] }, yes: [{ id: 'l', type: 'list', action: 'subscribe', listId: list.data.id }], no: [] },
    ])
    expect((await deleteListFor(ctx, list.data.id)).ok).toBe(false)
    const used = await withUserDb(ctx.userId, tx => linksOf(tx, scope(), 'automation', auto))
    expect(used.map(g => [g.title, g.items.map(i => i.label)])).toEqual([
      ['Mailing list', ['Newsletter']],
      ['Etichette', ['VIP']],
    ])
    expect(await withUserDb(ctx.userId, tx => tagUses(tx, scope(), [tag.data.id]))).toEqual({ [tag.data.id]: ['automazione “Promo VIP”'] })
    // Who cannot see automations learns that one uses it, not its name.
    const u = (await createTestUser()).userId
    await memberWithRole(ctx.accountId, u, 'cassa')
    expect(await withUserDb(u, tx => automationsUsing(tx, ctx.accountId, [list.data.id]))).toEqual([expect.objectContaining({ name: null, status: 'active' })])
    // Another business learns nothing.
    const other = await createTestUser()
    const otherAccount = (await createTestAccount(other.userId)).accountId
    expect(await withUserDb(other.userId, tx => automationsUsing(tx, ctx.accountId, [list.data.id]))).toEqual([])
    expect(await withUserDb(other.userId, tx => automationsUsing(tx, otherAccount, [list.data.id]))).toEqual([])
  })

  test('a person shows the fixed segments they are in', async () => {
    const anna = await person('Anna', false)
    const seg = await saveSegmentFor(ctx, { name: 'Cena di Natale', objectType: 'contact', kind: 'static' })
    if (!seg.ok) throw new Error(seg.error)
    await addToStaticSegmentFor(ctx, seg.data.id, [anna])
    expect(await withUserDb(ctx.userId, tx => linksOf(tx, scope(), 'contact', anna))).toEqual([
      { title: 'Segmenti fissi', items: [{ label: 'Cena di Natale', href: `/segmenti/${seg.data.id}` }] },
    ])
  })
})

describe('liste ed eventi', () => {
  test('invite from a list or a segment; who signs up enters the chosen list, only with the consent', async () => {
    const ev = await createEventFor(ctx, { name: 'Festa', type: 'live', startsOn: '2026-12-10', endsOn: '2026-12-10' })
    const invited = await createListFor(ctx, { name: 'Amici' })
    const join = await createListFor(ctx, { name: 'Partecipanti' })
    if (!ev.ok || !invited.ok || !join.ok) throw new Error('setup')
    const anna = await person('Anna', true)
    const bruno = await person('Bruno', false)
    await subscribeFor(ctx, invited.data.id, [anna, bruno], 'manual')
    expect(await inviteToEventFor(ctx, ev.data.id, { listId: invited.data.id })).toMatchObject({ ok: true, data: { added: 1, already: 0 } }) // Bruno has no consent: not in the list
    const seg = await saveSegmentFor(ctx, { name: 'Tutti', objectType: 'contact', kind: 'dynamic', definition: { match: 'all', conditions: [] } })
    if (!seg.ok) throw new Error(seg.error)
    expect(await inviteToEventFor(ctx, ev.data.id, { segmentId: seg.data.id })).toMatchObject({ ok: true, data: { added: 1, already: 1 } })
    expect(await adminDb.select().from(eventPeople).where(eq(eventPeople.eventId, ev.data.id))).toHaveLength(2)

    expect((await setEventListFor(ctx, ev.data.id, join.data.id)).ok).toBe(true)
    // A colleague marks people at the stand: they enter the list through the mail role, as the business chose.
    const u = (await createTestUser()).userId
    await memberWithRole(ctx.accountId, u, 'marketing')
    const mkt = { userId: u, accountId: ctx.accountId, role: grantFor('marketing') }
    expect((await setEventPersonFor(mkt, ev.data.id, anna, 'present')).ok).toBe(true)
    expect((await setEventPersonFor(ctx, ev.data.id, bruno, 'registered')).ok).toBe(true)
    const added = await quickAddPersonFor(ctx, ev.data.id, { name: 'Carla Verdi', email: 'carla@example.com', consentEmail: true })
    if (!added.ok) throw new Error(added.error)
    const members = await adminDb
      .select({ contactId: listSubscriptions.contactId, source: listSubscriptions.source })
      .from(listSubscriptions)
      .where(and(eq(listSubscriptions.listId, join.data.id)))
    expect(members.map(m => m.contactId).sort()).toEqual([anna, added.data.contactId].sort())
    expect(members.every(m => m.source === 'event')).toBe(true)
    // The list page shows the event.
    const links = await withUserDb(ctx.userId, tx => linksOf(tx, scope(), 'list', join.data.id))
    expect(links).toEqual([{ title: 'Eventi (chi partecipa entra qui)', items: [{ label: 'Festa', href: `/eventi/${ev.data.id}` }] }])
  })

  test('another business cannot use the lists or the events of this one', async () => {
    const ev = await createEventFor(ctx, { name: 'Festa', type: 'live', startsOn: '2026-12-10', endsOn: '2026-12-10' })
    const list = await createListFor(ctx, { name: 'Amici' })
    if (!ev.ok || !list.ok) throw new Error('setup')
    const other = await createTestUser()
    const otherCtx = { userId: other.userId, accountId: (await createTestAccount(other.userId)).accountId, role: grantFor('titolare') }
    const otherEvent = await createEventFor(otherCtx, { name: 'Sua', type: 'live', startsOn: '2026-12-10', endsOn: '2026-12-10' })
    if (!otherEvent.ok) throw new Error('setup')
    expect((await setEventListFor(otherCtx, otherEvent.data.id, list.data.id)).ok).toBe(false)
    expect((await inviteToEventFor(otherCtx, otherEvent.data.id, { listId: list.data.id })).ok).toBe(false)
    expect((await inviteToEventFor(otherCtx, ev.data.id, { listId: list.data.id })).ok).toBe(false)
    expect(await adminDb.select().from(contacts)).toHaveLength(0)
  })
})
