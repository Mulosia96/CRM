import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { deals } from '@/db/schema'
import { grantFor } from '@/features/members/permissions'
import { addStageFor, archivePipelineFor, createPipelineFor, deleteStageFor, listPipelines, moveStageFor, updateStageFor } from '@/features/sales/pipelines'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let accountId: string
let ownerId: string
let staffId: string
const owner = () => ({ userId: ownerId, accountId, role: grantFor('titolare') })
const staff = () => ({ userId: staffId, accountId, role: grantFor('collaboratore') })
const pipelines = () => withUserDb(ownerId, tx => listPipelines(tx, accountId))

beforeEach(async () => {
  await resetDb()
  ownerId = (await createTestUser()).userId
  accountId = (await createTestAccount(ownerId)).accountId
  staffId = (await createTestUser()).userId
  await memberWithRole(accountId, staffId, 'collaboratore')
})

describe('pipelines and stages', () => {
  test('a new open stage goes before "Vinta" and "Persa", and moves only among the open ones', async () => {
    const [p] = await pipelines()
    const r = await addStageFor(owner(), p.id, { name: '  Sopralluogo ' })
    expect(r.ok).toBe(true)
    let names = (await pipelines())[0].stages.map(s => s.name)
    expect(names).toEqual(['Nuovo contatto', 'Preventivo inviato', 'In trattativa', 'Sopralluogo', 'Vinta', 'Persa'])
    const sopralluogo = (await pipelines())[0].stages.find(s => s.name === 'Sopralluogo')!
    await moveStageFor(owner(), sopralluogo.id, -1)
    await moveStageFor(owner(), sopralluogo.id, 1)
    await moveStageFor(owner(), sopralluogo.id, 1) // already last of the open ones: nothing
    names = (await pipelines())[0].stages.map(s => s.name)
    expect(names.slice(-3)).toEqual(['Sopralluogo', 'Vinta', 'Persa'])
  })

  test('a collaborator cannot change them (settings), the owner can', async () => {
    const [p] = await pipelines()
    expect((await addStageFor(staff(), p.id, { name: 'X' })).ok).toBe(false)
    expect((await updateStageFor(owner(), p.stages[0].id, { name: 'Primo contatto', probability: 15 })).ok).toBe(true)
    expect((await pipelines())[0].stages[0]).toMatchObject({ name: 'Primo contatto', probability: 15 })
    expect((await updateStageFor(owner(), p.stages[0].id, { name: 'X', probability: 120 })).ok).toBe(false)
  })

  test('the last "Vinta" or "Persa" and the last open stage stay', async () => {
    const [p] = await pipelines()
    const won = p.stages.find(s => s.kind === 'won')!
    const r = await deleteStageFor(owner(), won.id, null)
    expect(r.ok).toBe(false)
  })

  test('deleting a stage with deals asks where to move them, then moves them', async () => {
    const [p] = await pipelines()
    const [first, second] = p.stages
    const [d] = await adminDb
      .insert(deals)
      .values({ accountId, pipelineId: p.id, stageId: second.id, title: 'Cucina', createdBy: ownerId })
      .returning({ id: deals.id })
    expect((await deleteStageFor(owner(), second.id, null)).ok).toBe(false)
    expect((await deleteStageFor(owner(), second.id, first.id)).ok).toBe(true)
    const [row] = await adminDb.select().from(deals).where(eq(deals.id, d.id))
    expect(row.stageId).toBe(first.id)
    expect((await pipelines())[0].stages.map(s => s.position)).toEqual([0, 1, 2, 3])
  })

  test('a new pipeline has its stages; the last active pipeline cannot be archived', async () => {
    const [first] = await pipelines()
    expect((await archivePipelineFor(owner(), first.id)).ok).toBe(false)
    const r = await createPipelineFor(owner(), { name: 'Lavori su commessa' })
    expect(r.ok).toBe(true)
    expect((await pipelines()).map(p => [p.name, p.stages.map(s => s.kind)])).toEqual([
      ['Vendite', ['open', 'open', 'open', 'won', 'lost']],
      ['Lavori su commessa', ['open', 'open', 'won', 'lost']],
    ])
    expect((await archivePipelineFor(owner(), first.id)).ok).toBe(true)
    expect((await pipelines()).map(p => p.name)).toEqual(['Lavori su commessa'])
  })
})
