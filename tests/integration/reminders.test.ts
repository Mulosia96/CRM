import { beforeEach, expect, test } from 'vitest'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { contacts } from '@/db/schema'
import { grantFor } from '@/features/members/permissions'
import { createDealFor } from '@/features/sales/deals'
import { createReminderFor, deleteReminderFor, listReminders, postponeReminderFor, remindersDue, setReminderDoneFor } from '@/features/sales/reminders'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

// Plan tappa 7, Task 7: reminders, the Rome day, late ones, who sees them, done and postponed.

let accountId: string
let owner: ServiceCtx
let staff: ServiceCtx
let cassa: ServiceCtx
let anna: string
let dealId: string

beforeEach(async () => {
  await resetDb()
  const o = (await createTestUser()).userId
  accountId = (await createTestAccount(o)).accountId
  owner = { userId: o, accountId, role: grantFor('titolare') }
  const s = (await createTestUser()).userId
  await memberWithRole(accountId, s, 'collaboratore')
  staff = { userId: s, accountId, role: grantFor('collaboratore') }
  const c = (await createTestUser()).userId
  await memberWithRole(accountId, c, 'cassa')
  cassa = { userId: c, accountId, role: grantFor('cassa') }
  const [p] = await adminDb.insert(contacts).values({ accountId, firstName: 'Anna', lastName: 'Rossi' }).returning({ id: contacts.id })
  anna = p.id
  const d = await createDealFor(owner, { title: 'Bagno Rossi', valueCents: 0, contactId: anna })
  dealId = d.ok ? d.data.id : ''
})

const due = (ctx: ServiceCtx, today: string) => withUserDb(ctx.userId, tx => remindersDue(tx, accountId, ctx.userId, today))

test('"Da fare oggi": mine of today and the late ones, the late first; not tomorrow, not done, not of others', async () => {
  await createReminderFor(owner, { title: 'Ieri', dueOn: '2026-12-01' })
  await createReminderFor(owner, { title: 'Oggi alle 9', dueOn: '2026-12-02', dueTime: '09:00' })
  await createReminderFor(owner, { title: 'Domani', dueOn: '2026-12-03' })
  await createReminderFor(owner, { title: 'Per il collaboratore', dueOn: '2026-12-02', assignedUserId: staff.userId })
  const done = await createReminderFor(owner, { title: 'Già fatto', dueOn: '2026-12-02' })
  await setReminderDoneFor(owner, done.ok ? done.data.id : '', true)

  expect((await due(owner, '2026-12-02')).map(r => r.title)).toEqual(['Ieri', 'Oggi alle 9'])
  expect((await due(staff, '2026-12-02')).map(r => r.title)).toEqual(['Per il collaboratore'])
})

test('linked to a deal: seen by who sees the deals, written only by them; the cash desk sees only what is assigned to it', async () => {
  await createReminderFor(owner, { title: 'Richiamare', dueOn: '2026-12-02', dealId })
  await createReminderFor(owner, { title: 'Chiama Anna', dueOn: '2026-12-02', dealId, assignedUserId: cassa.userId })
  const all = (ctx: ServiceCtx) => withUserDb(ctx.userId, tx => listReminders(tx, accountId, ctx.userId, { view: 'all' }))
  expect((await all(staff)).map(r => r.title).sort()).toEqual(['Chiama Anna', 'Richiamare'])
  expect((await all(cassa)).map(r => r.title)).toEqual(['Chiama Anna'])
  expect((await all(staff))[0]).toMatchObject({ about: 'Bagno Rossi', aboutHref: `/trattative/${dealId}` })
  expect(await createReminderFor(cassa, { title: 'x', dueOn: '2026-12-02', dealId })).toMatchObject({ ok: false, code: 'invalid' })
})

test('assigned only to someone of the account', async () => {
  const stranger = (await createTestUser()).userId
  expect(await createReminderFor(owner, { title: 'x', dueOn: '2026-12-02', assignedUserId: stranger })).toMatchObject({ ok: false, code: 'invalid' })
})

test('"Sposta a domani" counts from today in Rome, also for a late one', async () => {
  const r = await createReminderFor(owner, { title: 'In ritardo', dueOn: '2026-11-20' })
  const id = r.ok ? r.data.id : ''
  // 22:30 UTC is 23:30 in Rome, still the 31st.
  expect(await postponeReminderFor(owner, id, new Date('2026-12-31T22:30:00Z'))).toEqual({ ok: true, data: { dueOn: '2027-01-01' } })
  // 23:30 UTC is 00:30 of 1 January in Rome: tomorrow is the 2nd.
  expect(await postponeReminderFor(owner, id, new Date('2026-12-31T23:30:00Z'))).toEqual({ ok: true, data: { dueOn: '2027-01-02' } })
})

test('done and taken back; deleted only by the author or the owner', async () => {
  const r = await createReminderFor(staff, { title: 'Preventivo', dueOn: '2026-12-02', contactId: anna })
  const id = r.ok ? r.data.id : ''
  await setReminderDoneFor(staff, id, true)
  expect((await withUserDb(staff.userId, tx => listReminders(tx, accountId, staff.userId, { view: 'done' }))).map(x => x.title)).toEqual(['Preventivo'])
  await setReminderDoneFor(staff, id, false)
  expect((await due(staff, '2026-12-02')).map(x => x.title)).toEqual(['Preventivo'])
  const other = await createReminderFor(owner, { title: 'Del titolare', dueOn: '2026-12-02', assignedUserId: staff.userId })
  expect((await deleteReminderFor(staff, other.ok ? other.data.id : '')).ok).toBe(false)
  expect((await deleteReminderFor(owner, id)).ok).toBe(true)
})
