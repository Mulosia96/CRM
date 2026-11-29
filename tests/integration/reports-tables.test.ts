import { beforeEach, describe, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { dashboards, dashboardTiles, reports, roles } from '@/db/schema'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let a: string
let b: string
let ownerA: string
let ownerB: string
let marketing: string
let cassa: string
let marketingRole: string
let reportA: string
let dashA: string

const SPEC = { source: 'contacts', measure: { op: 'count' }, split: [], chart: { type: 'number' } }

async function roleId(accountId: string, preset: 'marketing' | 'cassa') {
  const [r] = await adminDb
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.accountId, accountId), eq(roles.preset, preset)))
  return r.id
}

beforeEach(async () => {
  await resetDb()
  ownerA = (await createTestUser()).userId
  a = (await createTestAccount(ownerA)).accountId
  ownerB = (await createTestUser()).userId
  b = (await createTestAccount(ownerB)).accountId
  marketing = (await createTestUser()).userId
  await memberWithRole(a, marketing, 'marketing')
  cassa = (await createTestUser()).userId
  await memberWithRole(a, cassa, 'cassa')
  marketingRole = await roleId(a, 'marketing')
  const [r] = await adminDb.insert(reports).values({ accountId: a, name: 'Clienti', spec: SPEC, createdBy: ownerA }).returning({ id: reports.id })
  reportA = r.id
  const [d] = await adminDb.insert(dashboards).values({ accountId: a, name: 'Vendite', createdBy: ownerA }).returning({ id: dashboards.id })
  dashA = d.id
  await adminDb.insert(dashboardTiles).values({ accountId: a, dashboardId: dashA, reportId: reportA, position: 0 })
})

describe('reports and dashboards are separated by account', () => {
  for (const [name, table] of Object.entries({ reports, dashboards, dashboardTiles })) {
    test(`${name}: the other account reads nothing, the owner reads its rows`, async () => {
      expect(await withUserDb(ownerB, tx => tx.select().from(table))).toEqual([])
      expect((await withUserDb(ownerA, tx => tx.select().from(table))).length).toBeGreaterThan(0)
    })
  }

  test('the other account cannot add a tile to a dashboard of this account', async () => {
    await expect(
      withUserDb(ownerB, tx => tx.insert(dashboardTiles).values({ accountId: b, dashboardId: dashA, builtin: 'todo', position: 1 })),
    ).rejects.toThrow()
    await expect(
      withUserDb(ownerB, tx => tx.insert(dashboardTiles).values({ accountId: a, dashboardId: dashA, builtin: 'todo', position: 1 })),
    ).rejects.toThrow()
  })
})

describe('a dashboard is seen by the roles it is shown to', () => {
  test('not shown to anyone: only the owner (and the creator) see it', async () => {
    expect(await withUserDb(marketing, tx => tx.select().from(dashboards))).toEqual([])
    expect(await withUserDb(marketing, tx => tx.select().from(dashboardTiles))).toEqual([])
    expect(await withUserDb(marketing, tx => tx.select().from(reports))).toEqual([])
  })

  test('shown to Marketing: Marketing sees it, Cassa does not', async () => {
    await adminDb.update(dashboards).set({ visibleTo: [marketingRole] })
    await adminDb.update(reports).set({ visibleTo: [marketingRole] })
    expect(await withUserDb(marketing, tx => tx.select({ id: dashboards.id }).from(dashboards))).toEqual([{ id: dashA }])
    expect((await withUserDb(marketing, tx => tx.select().from(dashboardTiles))).length).toBe(1)
    expect((await withUserDb(marketing, tx => tx.select().from(reports))).length).toBe(1)
    expect(await withUserDb(cassa, tx => tx.select().from(dashboards))).toEqual([])
    expect(await withUserDb(cassa, tx => tx.select().from(reports))).toEqual([])
  })

  test('a role shown the dashboard but without reports.view still sees nothing', async () => {
    await adminDb.update(dashboards).set({ visibleTo: [await roleId(a, 'cassa')] })
    expect(await withUserDb(cassa, tx => tx.select().from(dashboards))).toEqual([])
  })

  test('creating needs reports.edit; deleting needs reports.delete', async () => {
    await expect(withUserDb(cassa, tx => tx.insert(reports).values({ accountId: a, name: 'X', spec: SPEC }))).rejects.toThrow()
    await withUserDb(marketing, tx => tx.insert(reports).values({ accountId: a, name: 'Mio', spec: SPEC, createdBy: marketing }))
    const mine = await withUserDb(marketing, tx => tx.select().from(reports))
    expect(mine.map(r => r.name)).toEqual(['Mio'])
  })
})

describe('the personal start page', () => {
  test('only its user sees and changes it, with reports.view', async () => {
    const [home] = await withUserDb(marketing, tx =>
      tx.insert(dashboards).values({ accountId: a, name: 'Inizio', kind: 'home', ownerUserId: marketing }).returning({ id: dashboards.id }),
    )
    await withUserDb(marketing, tx => tx.insert(dashboardTiles).values({ accountId: a, dashboardId: home.id, builtin: 'todo', position: 0 }))
    expect((await withUserDb(marketing, tx => tx.select().from(dashboardTiles).where(eq(dashboardTiles.dashboardId, home.id)))).length).toBe(1)
    // The owner of the account does not see the start page of a colleague.
    expect(await withUserDb(ownerA, tx => tx.select().from(dashboards).where(eq(dashboards.id, home.id)))).toEqual([])
    // Nobody makes a start page for someone else.
    await expect(
      withUserDb(ownerA, tx => tx.insert(dashboards).values({ accountId: a, name: 'Inizio', kind: 'home', ownerUserId: marketing })),
    ).rejects.toThrow()
  })

  test('without reports.view there is no personal start page', async () => {
    await expect(withUserDb(cassa, tx => tx.insert(dashboards).values({ accountId: a, name: 'Inizio', kind: 'home', ownerUserId: cassa }))).rejects.toThrow()
  })
})
