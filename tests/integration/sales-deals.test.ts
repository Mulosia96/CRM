import { beforeEach, describe, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { auditLog, contacts, deals, timelineEvents } from '@/db/schema'
import { grantFor } from '@/features/members/permissions'
import { createDealFor, deleteDealFor, getDeal, listDeals, loadBoard, moveDealFor, openDealsSummary } from '@/features/sales/deals'
import { listPipelines } from '@/features/sales/pipelines'
import { hiddenKinds, listTimeline } from '@/features/timeline/service'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let accountId: string
let ownerId: string
let staffId: string
let cassaId: string
let anna: string
const owner = () => ({ userId: ownerId, accountId, role: grantFor('titolare') })
const staff = () => ({ userId: staffId, accountId, role: grantFor('collaboratore') })
const cassa = () => ({ userId: cassaId, accountId, role: grantFor('cassa') })
const pipeline = async () => (await withUserDb(ownerId, tx => listPipelines(tx, accountId)))[0]
const stage = async (name: string) => (await pipeline()).stages.find(s => s.name === name)!

beforeEach(async () => {
  await resetDb()
  ownerId = (await createTestUser()).userId
  accountId = (await createTestAccount(ownerId)).accountId
  staffId = (await createTestUser()).userId
  await memberWithRole(accountId, staffId, 'collaboratore')
  cassaId = (await createTestUser()).userId
  await memberWithRole(accountId, cassaId, 'cassa')
  const [c] = await adminDb.insert(contacts).values({ accountId, firstName: 'Anna', lastName: 'Rossi' }).returning({ id: contacts.id })
  anna = c.id
})

describe('deals', () => {
  test('a new deal starts in the first open stage, belongs to who made it and is told in the history of the person', async () => {
    const r = await createDealFor(staff(), { title: 'Cucina su misura', valueCents: 850000, contactId: anna })
    expect(r.ok).toBe(true)
    const d = await withUserDb(ownerId, tx => getDeal(tx, accountId, r.ok ? r.data.id : ''))
    expect(d).toMatchObject({ title: 'Cucina su misura', stageName: 'Nuovo contatto', ownerUserId: staffId, customer: 'Anna Rossi' })
    const ofAnna = await withUserDb(ownerId, tx => listTimeline(tx, accountId, 'contact', anna, undefined, []))
    expect(ofAnna.items.map(i => [i.kind, i.data.op])).toContainEqual(['deal', 'created'])
  })

  test('the cash desk cannot create deals nor see them in the history', async () => {
    expect((await createDealFor(cassa(), { title: 'X', valueCents: 0 })).ok).toBe(false)
    await createDealFor(owner(), { title: 'Cucina', valueCents: 100, contactId: anna })
    const seen = await withUserDb(cassaId, tx => listTimeline(tx, accountId, 'contact', anna, undefined, hiddenKinds(grantFor('cassa'))))
    expect(seen.items.filter(i => i.kind === 'deal')).toEqual([])
    // Even asking the database directly.
    const raw = await withUserDb(cassaId, tx => tx.select().from(timelineEvents).where(eq(timelineEvents.kind, 'deal')))
    expect(raw).toEqual([])
  })

  test('a person of another account cannot be linked', async () => {
    const otherOwner = (await createTestUser()).userId
    const other = (await createTestAccount(otherOwner)).accountId
    const [c] = await adminDb.insert(contacts).values({ accountId: other, firstName: 'Bea' }).returning({ id: contacts.id })
    expect((await createDealFor(owner(), { title: 'X', valueCents: 0, contactId: c.id })).ok).toBe(false)
  })

  test('moving: stage_changed_at only when the stage changes; "lost" needs a reason; won and lost set their date; reopening clears them', async () => {
    const r = await createDealFor(owner(), { title: 'Bagno', valueCents: 300000, contactId: anna })
    const id = r.ok ? r.data.id : ''
    const [{ stageChangedAt: t0 }] = await adminDb.select().from(deals).where(eq(deals.id, id))
    const negotiating = await stage('In trattativa')
    expect((await moveDealFor(owner(), id, negotiating.id)).ok).toBe(true)
    const [after] = await adminDb.select().from(deals).where(eq(deals.id, id))
    expect(after.stageChangedAt.getTime()).toBeGreaterThanOrEqual(t0.getTime())
    expect((await moveDealFor(owner(), id, negotiating.id)).ok).toBe(true) // same stage: nothing changes
    const [same] = await adminDb.select().from(deals).where(eq(deals.id, id))
    expect(same.stageChangedAt).toEqual(after.stageChangedAt)

    const lost = await stage('Persa')
    expect((await moveDealFor(owner(), id, lost.id)).ok).toBe(false)
    expect((await moveDealFor(owner(), id, lost.id, '  Prezzo troppo alto ')).ok).toBe(true)
    const [l] = await adminDb.select().from(deals).where(eq(deals.id, id))
    expect(l.lostReason).toBe('Prezzo troppo alto')
    expect(l.lostAt).not.toBeNull()

    const won = await stage('Vinta')
    await moveDealFor(owner(), id, won.id)
    const [w] = await adminDb.select().from(deals).where(eq(deals.id, id))
    expect([w.wonAt !== null, w.lostAt, w.lostReason]).toEqual([true, null, null])

    await moveDealFor(owner(), id, negotiating.id)
    const [o] = await adminDb.select().from(deals).where(eq(deals.id, id))
    expect([o.wonAt, o.lostAt]).toEqual([null, null])
    const ops = (await withUserDb(ownerId, tx => listTimeline(tx, accountId, 'deal', id, undefined, []))).items.map(i => i.data.op)
    expect(ops).toEqual(['reopened', 'won', 'lost', 'moved', 'created'])
    const audit = await adminDb
      .select({ a: auditLog.action })
      .from(auditLog)
      .where(and(eq(auditLog.accountId, accountId), eq(auditLog.entityId, id)))
    expect(audit.map(x => x.a).sort()).toEqual(['deal_created', 'deal_lost', 'deal_stage_changed', 'deal_stage_changed', 'deal_won'])
  })

  test('a stage of another pipeline is refused', async () => {
    const r = await createDealFor(owner(), { title: 'Bagno', valueCents: 0 })
    expect((await moveDealFor(owner(), r.ok ? r.data.id : '', '00000000-0000-4000-8000-000000000000')).ok).toBe(false)
  })

  test('the board: totals and counts per stage, filters, deleted deals out', async () => {
    const a = await createDealFor(owner(), { title: 'Cucina', valueCents: 100000 })
    await createDealFor(owner(), { title: 'Bagno', valueCents: 50000, ownerUserId: staffId })
    await createDealFor(owner(), { title: 'Porta', valueCents: 25 })
    await deleteDealFor(owner(), a.ok ? a.data.id : '')
    const p = await pipeline()
    const board = await withUserDb(ownerId, tx => loadBoard(tx, accountId, p))
    expect(board[0]).toMatchObject({ count: 2, totalCents: 50025 })
    expect(board[0].deals.map(d => d.title).sort()).toEqual(['Bagno', 'Porta'])
    const mine = await withUserDb(ownerId, tx => loadBoard(tx, accountId, p, { ownerUserId: staffId }))
    expect(mine[0].deals.map(d => d.title)).toEqual(['Bagno'])
    expect((await withUserDb(ownerId, tx => listDeals(tx, accountId, p.id, { q: 'por' }))).map(d => d.title)).toEqual(['Porta'])
    expect(await withUserDb(ownerId, tx => openDealsSummary(tx, accountId))).toEqual({ count: 2, valueCents: 50025 })
  })

  test('a collaborator cannot delete a deal (sales.delete)', async () => {
    const r = await createDealFor(owner(), { title: 'Cucina', valueCents: 0 })
    expect((await deleteDealFor(staff(), r.ok ? r.data.id : '')).ok).toBe(false)
  })
})
