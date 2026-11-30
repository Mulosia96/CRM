import { and, eq } from 'drizzle-orm'
import { beforeEach, describe, expect, test } from 'vitest'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { automations, contacts, notifications, tasks } from '@/db/schema'
import { processSignals, runAutomationsOnce } from '@/features/automations/engine'
import { updateContactFor } from '@/features/contacts/service'
import { grantFor, type PresetKey } from '@/features/members/permissions'
import { noticeDueTasks } from '@/features/tasks/daily'
import { createTaskFor, deleteTaskFor, listTasks, moveTaskFor, myTasksToday, updateTaskFor } from '@/features/tasks/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

// Plan tappa 10, Task 5: attività del team.

let accountId: string
let owner: ServiceCtx
let staff: ServiceCtx
let reader: ServiceCtx
let anna: string

async function member(preset: PresetKey): Promise<ServiceCtx> {
  const u = (await createTestUser()).userId
  await memberWithRole(accountId, u, preset)
  return { userId: u, accountId, role: grantFor(preset) }
}

const noticesOf = (userId: string) => adminDb.select().from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.accountId, accountId)))

beforeEach(async () => {
  await resetDb()
  const o = (await createTestUser()).userId
  accountId = (await createTestAccount(o)).accountId
  owner = { userId: o, accountId, role: grantFor('titolare') }
  staff = await member('collaboratore')
  reader = await member('sola_lettura')
  const [c] = await adminDb.insert(contacts).values({ accountId, firstName: 'Anna', lastName: 'Rossi', email: 'anna@example.com' }).returning({ id: contacts.id })
  anna = c.id
})

describe('tasks', () => {
  test('a task for a colleague: they get a notice, everyone with the area sees it with what it is about', async () => {
    const r = await createTaskFor(owner, { title: 'Preparare l’offerta', assignedUserId: staff.userId, contactId: anna, dueOn: '2026-12-02', priority: 'high' })
    expect(r.ok).toBe(true)
    expect((await noticesOf(staff.userId)).map(n => n.title)).toEqual(['Ti è stata assegnata un’attività'])
    const mine = await withUserDb(staff.userId, tx => listTasks(tx, accountId, staff.userId, { who: 'mine' }))
    expect(mine).toMatchObject([{ title: 'Preparare l’offerta', about: 'Anna Rossi', aboutHref: `/contatti/${anna}`, priority: 'high', status: 'todo' }])
    expect(await withUserDb(reader.userId, tx => listTasks(tx, accountId, reader.userId, { who: 'all' }))).toHaveLength(1)
    // Assigning it to oneself does not notify.
    await createTaskFor(owner, { title: 'Mia', assignedUserId: owner.userId })
    expect(await noticesOf(owner.userId)).toHaveLength(0)
  })

  test('who can only view moves only the tasks assigned to them, and changes nothing else', async () => {
    const others = await createTaskFor(owner, { title: 'Di altri', assignedUserId: staff.userId })
    const own = await createTaskFor(owner, { title: 'Sua', assignedUserId: reader.userId })
    if (!others.ok || !own.ok) throw new Error('setup')
    expect((await createTaskFor(reader, { title: 'No' })).ok).toBe(false)
    expect((await moveTaskFor(reader, others.data.id, 'done')).ok).toBe(false)
    expect((await moveTaskFor(reader, own.data.id, 'done')).ok).toBe(true)
    const [row] = await adminDb.select().from(tasks).where(eq(tasks.id, own.data.id))
    expect(row.status).toBe('done')
    expect(row.doneAt).not.toBeNull()
    // Straight to the database, past the service: the title stays.
    await expect(withUserDb(reader.userId, tx => tx.update(tasks).set({ title: 'Cambiata' }).where(eq(tasks.id, own.data.id)))).rejects.toThrow()
    expect((await deleteTaskFor(reader, own.data.id)).ok).toBe(false)
    expect((await deleteTaskFor(staff, own.data.id)).ok).toBe(false) // collaboratore: no delete
    expect((await deleteTaskFor(owner, own.data.id)).ok).toBe(true)
  })

  test('back to "da fare" clears the date it was done; another business sees nothing', async () => {
    const r = await createTaskFor(owner, { title: 'Chiamare', status: 'done' })
    if (!r.ok) throw new Error(r.error)
    await moveTaskFor(owner, r.data.id, 'todo')
    expect((await adminDb.select().from(tasks).where(eq(tasks.id, r.data.id)))[0].doneAt).toBeNull()
    const other = (await createTestUser()).userId
    const otherAccount = (await createTestAccount(other)).accountId
    expect(await withUserDb(other, tx => listTasks(tx, otherAccount, other, { who: 'all' }))).toEqual([])
    expect(await withUserDb(other, tx => tx.select().from(tasks))).toEqual([])
    expect((await updateTaskFor({ userId: other, accountId: otherAccount, role: grantFor('titolare') }, r.data.id, { title: 'x' })).ok).toBe(false)
    expect((await createTaskFor(owner, { title: 'x', assignedUserId: other })).ok).toBe(false)
  })

  test('the notice of the due day: from 8 in Rome, once', async () => {
    await createTaskFor(owner, { title: 'Oggi', assignedUserId: staff.userId, dueOn: '2026-12-03' })
    await createTaskFor(owner, { title: 'Domani', assignedUserId: staff.userId, dueOn: '2026-12-04' })
    const before = (await noticesOf(staff.userId)).length
    expect(await noticeDueTasks(new Date('2026-12-03T06:30:00Z'))).toBe(0) // 7:30 in Rome
    expect(await noticeDueTasks(new Date('2026-12-03T07:05:00Z'))).toBe(1)
    expect(await noticeDueTasks(new Date('2026-12-03T09:00:00Z'))).toBe(0)
    const notices = await noticesOf(staff.userId)
    expect(notices.length - before).toBe(1)
    expect(notices.some(n => n.title === 'Attività da fare oggi' && n.body === 'Oggi')).toBe(true)
    const today = await withUserDb(staff.userId, tx => myTasksToday(tx, accountId, staff.userId, '2026-12-03'))
    expect(today.map(t => t.title)).toEqual(['Oggi'])
  })

  test('the automation step makes a task about the person, for the chosen colleague', async () => {
    const [a] = await adminDb
      .insert(automations)
      .values({
        accountId,
        name: 'Nuovi SQL',
        kind: 'trigger',
        status: 'active',
        trigger: { type: 'stage_changed', stage: 'sql' },
        steps: [{ id: 't', type: 'task', title: 'Chiamare {{nome}}', inDays: 2, assignTo: staff.userId, priority: 'high' }],
        activatedAt: new Date(),
        createdBy: owner.userId,
      } as typeof automations.$inferInsert)
      .returning()
    await updateContactFor(owner, anna, { firstName: 'Anna', lastName: 'Rossi', email: 'anna@example.com', stage: 'sql' })
    const now = new Date('2026-12-03T09:00:00Z')
    await processSignals(now)
    await runAutomationsOnce({ now })
    const [t] = await adminDb.select().from(tasks).where(eq(tasks.automationId, a.id))
    expect(t).toMatchObject({ title: 'Chiamare Anna', dueOn: '2026-12-05', assignedUserId: staff.userId, contactId: anna, priority: 'high' })
    expect((await noticesOf(staff.userId)).some(n => n.href === `/attivita?apri=${t.id}`)).toBe(true)
  })
})
