import { and, eq } from 'drizzle-orm'
import { beforeEach, describe, expect, test } from 'vitest'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { contacts, dashboardTiles, reports, roles, segmentMembers } from '@/db/schema'
import { grantFor } from '@/features/members/permissions'
import {
  addTileFor,
  createDashboardFor,
  createFromTemplateFor,
  fitGrain,
  getHome,
  personalizeHomeFor,
  resetHomeFor,
  deleteDashboardFor,
  getDashboard,
  listDashboards,
  removeTileFor,
  saveLayoutFor,
  shareDashboardFor,
  usesTime,
} from '@/features/reports/dashboards'
import { deleteReportFor, listReports, reportPeopleFor, saveReportFor, segmentFromReportFor } from '@/features/reports/service'
import type { ReportSpec } from '@/features/reports/spec'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let accountId: string
let ownerId: string
let staffId: string
let staffRoleId: string

const owner = () => ({ userId: ownerId, accountId, role: grantFor('titolare') })
const staff = () => ({ userId: staffId, accountId, role: grantFor('collaboratore', staffRoleId) })

const byCity: ReportSpec = { source: 'contacts', measure: { op: 'count' }, split: [{ field: 'city' }], chart: { type: 'bar' } }

beforeEach(async () => {
  await resetDb()
  ownerId = (await createTestUser()).userId
  accountId = (await createTestAccount(ownerId)).accountId
  staffId = (await createTestUser()).userId
  await memberWithRole(accountId, staffId, 'collaboratore')
  const [r] = await adminDb
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.accountId, accountId), eq(roles.preset, 'collaboratore')))
  staffRoleId = r.id
  await adminDb.insert(contacts).values([
    { accountId, firstName: 'Anna', email: 'anna@example.com', address: { city: 'Cagliari' } },
    { accountId, firstName: 'Bruno', address: { city: 'Cagliari' } },
    { accountId, firstName: 'Carla', address: { city: 'Sassari' } },
  ])
})

describe('saved reports', () => {
  test('the owner saves, a collaborator cannot, and sees it only once shared', async () => {
    const saved = await saveReportFor(owner(), null, { name: 'Per città', spec: byCity })
    expect(saved.ok).toBe(true)
    expect((await saveReportFor(staff(), null, { name: 'x', spec: byCity })).ok).toBe(false)
    expect(await withUserDb(staffId, tx => listReports(tx, accountId))).toHaveLength(0)

    const id = saved.ok ? saved.data.id : ''
    await saveReportFor(owner(), id, { name: 'Per città', spec: byCity, visibleTo: [staffRoleId] })
    expect((await withUserDb(staffId, tx => listReports(tx, accountId))).map(r => r.name)).toEqual(['Per città'])
  })

  test('a broken definition is refused with a sentence', async () => {
    const r = await saveReportFor(owner(), null, { name: 'Rotto', spec: { source: 'nope' } })
    expect(r.ok).toBe(false)
  })

  test('deleting needs the delete permission and is recorded', async () => {
    const saved = await saveReportFor(owner(), null, { name: 'Per città', spec: byCity, visibleTo: [staffRoleId] })
    const id = saved.ok ? saved.data.id : ''
    expect((await deleteReportFor(staff(), id)).ok).toBe(false)
    expect((await deleteReportFor(owner(), id)).ok).toBe(true)
    expect(await adminDb.select().from(reports)).toHaveLength(0)
  })
})

describe('the people behind a number', () => {
  test('a bar gives its people, and a static segment with them', async () => {
    const people = await reportPeopleFor(owner(), byCity, ['Cagliari'])
    expect(people.ok && people.data.total).toBe(2)
    expect(people.ok && people.data.people.map(p => p.name)).toEqual(['Anna', 'Bruno'])

    const seg = await segmentFromReportFor(owner(), byCity, ['Cagliari'], 'Da Cagliari')
    expect(seg.ok).toBe(true)
    const members = await adminDb
      .select()
      .from(segmentMembers)
      .where(eq(segmentMembers.segmentId, seg.ok ? seg.data.id : ''))
    expect(members).toHaveLength(2)
  })
})

describe('dashboards', () => {
  async function report(name: string, visibleTo: string[] = []) {
    const r = await saveReportFor(owner(), null, { name, spec: byCity, visibleTo })
    if (!r.ok) throw new Error(r.error)
    return r.data.id
  }

  test('tiles are added, moved and resized, and only editors may do it', async () => {
    const d = await createDashboardFor(owner(), { name: 'Vendite' })
    const id = d.ok ? d.data.id : ''
    const a = await addTileFor(owner(), id, await report('A'))
    const b = await addTileFor(owner(), id, await report('B'))
    const ta = a.ok ? a.data.id : ''
    const tb = b.ok ? b.data.id : ''
    expect(
      (
        await saveLayoutFor(owner(), id, [
          { id: tb, width: 12, height: 3 },
          { id: ta, width: 6, height: 2 },
        ])
      ).ok,
    ).toBe(true)
    const got = await withUserDb(ownerId, tx => getDashboard(tx, accountId, id))
    expect(got?.tiles.map(t => [t.report?.name, t.width, t.height])).toEqual([
      ['B', 12, 3],
      ['A', 6, 2],
    ])
    expect((await saveLayoutFor(owner(), id, [{ id: ta, width: 5, height: 2 }])).ok).toBe(false)

    await shareDashboardFor(owner(), id, [staffRoleId])
    expect((await saveLayoutFor(staff(), id, [{ id: ta, width: 12, height: 2 }])).ok).toBe(false)
    expect((await removeTileFor(staff(), id, ta)).ok).toBe(false)
    expect((await removeTileFor(owner(), id, ta)).ok).toBe(true)
  })

  test('sharing a dashboard shares the reports on it', async () => {
    const d = await createDashboardFor(owner(), { name: 'Clienti' })
    const id = d.ok ? d.data.id : ''
    await addTileFor(owner(), id, await report('Per città'))
    expect(await withUserDb(staffId, tx => listDashboards(tx, accountId))).toHaveLength(0)

    expect((await shareDashboardFor(owner(), id, [staffRoleId])).ok).toBe(true)
    expect((await withUserDb(staffId, tx => listDashboards(tx, accountId))).map(x => x.name)).toEqual(['Clienti'])
    const seen = await withUserDb(staffId, tx => getDashboard(tx, accountId, id))
    expect(seen?.tiles[0].report?.name).toBe('Per città')
  })

  test('deleting a dashboard removes its tiles, not its reports', async () => {
    const d = await createDashboardFor(owner(), { name: 'Prova' })
    const id = d.ok ? d.data.id : ''
    await addTileFor(owner(), id, await report('Resta'))
    expect((await deleteDashboardFor(staff(), id)).ok).toBe(false)
    expect((await deleteDashboardFor(owner(), id)).ok).toBe(true)
    expect(await adminDb.select().from(dashboardTiles)).toHaveLength(0)
    expect(await adminDb.select().from(reports)).toHaveLength(1)
  })

  test('the dashboard period applies only to reports about a time', () => {
    expect(usesTime(byCity)).toBe(false)
    expect(usesTime({ ...byCity, split: [{ field: 'created', grain: 'month' }] })).toBe(true)
    expect(usesTime({ ...byCity, period: { preset: '30g' } })).toBe(true)
    const monthly: ReportSpec = { ...byCity, split: [{ field: 'created_at', grain: 'month' }] }
    expect(fitGrain(monthly, '30g').split[0].grain).toBe('week')
    expect(fitGrain(monthly, '7g').split[0].grain).toBe('day')
    expect(fitGrain(monthly, '12m').split[0].grain).toBe('month')
    expect(fitGrain({ ...byCity, split: [{ field: 'created_at', grain: 'day' }] }, '30g').split[0].grain).toBe('day')
  })

  test('a ready-made dashboard comes with its reports, only for the parts that are on', async () => {
    const modules = { loyalty: false, orders: true, sales: false, campaigns: false, events: false }
    const made = await createFromTemplateFor({ ...owner(), modules }, 'vendite')
    expect(made.ok).toBe(true)
    const d = await withUserDb(ownerId, tx => getDashboard(tx, accountId, made.ok ? made.data.id : ''))
    expect(d?.templateKey).toBe('vendite')
    expect(d?.tiles.map(t => t.report?.name)).toEqual([
      'Venduto',
      'Spesa media per cliente',
      'Vendite nel tempo',
      'Vendite per canale',
      'Prodotti più venduti',
      'Vendite per regione',
    ])
    expect((await createFromTemplateFor({ ...owner(), modules: { ...modules, orders: false } }, 'vendite')).ok).toBe(false)
    expect((await createFromTemplateFor({ ...staff(), modules }, 'clienti')).ok).toBe(false)
  })

  test('the personal start page: the usual tiles, "Da fare oggi" first and fixed, only mine', async () => {
    const made = await personalizeHomeFor(staff())
    expect(made.ok).toBe(true)
    const again = await personalizeHomeFor(staff())
    expect(again.ok && made.ok && again.data.id === made.data.id).toBe(true)
    const home = await withUserDb(staffId, tx => getHome(tx, accountId, staffId))
    expect(home?.tiles.map(t => t.builtin)).toEqual(['todo', 'weekly', 'kpis'])
    expect(await withUserDb(ownerId, tx => getHome(tx, accountId, staffId))).toBeNull()

    const [todo, weekly, kpis] = home!.tiles
    const id = home!.id
    expect((await removeTileFor(staff(), id, todo.id)).ok).toBe(false)
    expect((await saveLayoutFor(staff(), id, [weekly, todo, kpis].map(t => ({ id: t.id, width: t.width, height: t.height })))).ok).toBe(false)
    expect((await saveLayoutFor(staff(), id, [todo, kpis, weekly].map(t => ({ id: t.id, width: 12, height: 1 })))).ok).toBe(true)
    // A collaborator cannot save reports, but can put one shared with the role on the own start page.
    const shared = await saveReportFor(owner(), null, { name: 'Per città', spec: byCity, visibleTo: [staffRoleId] })
    expect((await addTileFor(staff(), id, shared.ok ? shared.data.id : '')).ok).toBe(true)
    expect((await removeTileFor(staff(), id, kpis.id)).ok).toBe(true)

    expect((await resetHomeFor(staff())).ok).toBe(true)
    expect(await withUserDb(staffId, tx => getHome(tx, accountId, staffId))).toBeNull()
  })
})
