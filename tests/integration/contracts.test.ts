import { beforeEach, describe, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { automationEnrollments, automations, contacts, contractEvents, contracts, emailMessages, subscriptions, tasks, timelineEvents } from '@/db/schema'
import { runDaily } from '@/features/automations/daily'
import { runAutomationsOnce } from '@/features/automations/engine'
import { runReport } from '@/features/reports/run'
import { runContractsMorning } from '@/features/contracts/morning'
import {
  addContractFileFor,
  cancelContractFor,
  contractFileUrlFor,
  createContractFor,
  deleteContractFor,
  getContract,
  listContracts,
  draftFromDeal,
  renewContractFor,
  totalsOf,
  type ContractInput,
} from '@/features/contracts/service'
import { grantFor } from '@/features/members/permissions'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

// Tappa 14: contracts with their dates, the plan, the private files and the morning alerts.

let owner: ServiceCtx
let accountId: string
let anna: string
/** 10:00 in Rome of a calendar day (winter time). */
const romeMorning = (day: string) => new Date(`${day}T09:00:00Z`)

const input = (over: Partial<ContractInput> = {}): ContractInput => ({
  title: 'Manutenzione caldaia',
  kind: 'Manutenzione',
  contactId: anna,
  valueCents: 5000,
  frequency: 'month',
  startsOn: '2027-01-01',
  endsOn: '2027-12-31',
  tacitRenewal: true,
  noticeDays: 60,
  ...over,
})
async function made(over: Partial<ContractInput> = {}, ctx = owner) {
  const r = await createContractFor(ctx, input(over))
  if (!r.ok) throw new Error(r.error)
  return r.data.id
}
const one = (id: string, ctx = owner) => withUserDb(ctx.userId, tx => getContract(tx, ctx.accountId, id, romeMorning('2027-06-01')))

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  accountId = (await createTestAccount(u.userId, 'Termoidraulica Pinna')).accountId
  await adminDb.execute(`update accounts set modules = modules || '{"contracts": true}'::jsonb where id = '${accountId}'`)
  owner = { userId: u.userId, accountId, role: grantFor('titolare') }
  ;[{ id: anna }] = await adminDb.insert(contacts).values({ accountId, firstName: 'Anna', lastName: 'Rossi', email: 'anna@example.com' }).returning({ id: contacts.id })
})

describe('a contract', () => {
  test('values, list, totals and the timeline of the customer', async () => {
    const id = await made()
    const c = await one(id)
    expect(c).toMatchObject({ annualCents: 60000, totalCents: 60000, noticeDeadline: '2027-11-01', state: 'active', customer: 'Anna Rossi', ownerUserId: owner.userId })
    const rows = await withUserDb(owner.userId, tx => listContracts(tx, accountId, { within: 90 }, romeMorning('2027-11-01')))
    expect(rows.map(r => r.state)).toEqual(['expiring'])
    expect(totalsOf(rows, romeMorning('2027-11-01'))).toEqual({ activeAnnualCents: 60000, activeCount: 1, endingIn90: 1, tacit: 1 })
    const tl = await adminDb.select().from(timelineEvents).where(and(eq(timelineEvents.entityId, anna), eq(timelineEvents.kind, 'contract')))
    expect(tl).toHaveLength(1)
  })

  test('the customer is required to be active; tacit renewal needs an end', async () => {
    expect(await createContractFor(owner, input({ contactId: null }))).toMatchObject({ ok: false, error: expect.stringContaining('cliente') })
    expect((await createContractFor(owner, input({ contactId: null, status: 'draft' }))).ok).toBe(true)
    expect(await createContractFor(owner, input({ endsOn: null }))).toMatchObject({ ok: false, error: expect.stringContaining('fine') })
  })

  test('renew one period with a click, cancel, and the history', async () => {
    const id = await made()
    expect(await renewContractFor(owner, id)).toMatchObject({ ok: true, data: { endsOn: '2028-12-31' } })
    expect(await one(id)).toMatchObject({ startsOn: '2028-01-01', endsOn: '2028-12-31', renewals: 1 })
    expect(await cancelContractFor(owner, id, { on: '2028-05-01', reason: 'Cambia fornitore' })).toMatchObject({ ok: true })
    const c = await one(id)
    expect(c).toMatchObject({ status: 'cancelled', cancelReason: 'Cambia fornitore' })
    expect(c!.events.map(e => e.kind)).toEqual(expect.arrayContaining(['created', 'renewed', 'cancelled']))
  })
})

describe('who and how many', () => {
  test('who does not see the deals sees no contracts; another business neither', async () => {
    const id = await made()
    const till = await createTestUser()
    await memberWithRole(accountId, till.userId, 'cassa')
    const tillCtx: ServiceCtx = { userId: till.userId, accountId, role: grantFor('cassa') }
    expect(await withUserDb(till.userId, tx => tx.select().from(contracts))).toHaveLength(0)
    expect((await createContractFor(tillCtx, input())).ok).toBe(false)
    const u2 = await createTestUser()
    const other = (await createTestAccount(u2.userId, 'Altra')).accountId
    expect(await withUserDb(u2.userId, tx => getContract(tx, other, id))).toBeNull()
    expect((await renewContractFor({ userId: u2.userId, accountId: other, role: grantFor('titolare') }, id)).ok).toBe(false)
  })

  test('Base keeps 10 active contracts; drafts do not count; Pro has no limit; read-only writes nothing', async () => {
    await adminDb.update(subscriptions).set({ planKey: 'base', status: 'active' }).where(eq(subscriptions.accountId, accountId))
    for (let i = 0; i < 10; i++) await made({ title: `Contratto ${i}` })
    expect(await createContractFor(owner, input())).toMatchObject({ ok: false, code: 'limit_reached' })
    expect((await createContractFor(owner, input({ status: 'draft' }))).ok).toBe(true)
    await adminDb.update(subscriptions).set({ planKey: 'pro' }).where(eq(subscriptions.accountId, accountId))
    expect((await createContractFor(owner, input())).ok).toBe(true)
    await adminDb
      .update(subscriptions)
      .set({ status: 'read_only', trialEndsAt: new Date(Date.now() - 1000) })
      .where(eq(subscriptions.accountId, accountId))
    expect(await createContractFor(owner, input())).toMatchObject({ ok: false, code: 'forbidden' })
  })
})

describe('private files', () => {
  test('a PDF is uploaded, opened with a short link only by who may, and removed with the contract', async () => {
    const id = await made()
    const pdf = new File([new Uint8Array([37, 80, 68, 70, 45, 49])], 'firmato.pdf', { type: 'application/pdf' })
    const up = await addContractFileFor(owner, id, pdf)
    expect(up.ok).toBe(true)
    expect(await addContractFileFor(owner, id, new File(['x'], 'a.exe', { type: 'application/x-msdownload' }))).toMatchObject({ ok: false })
    const fileId = up.ok ? up.data.id : ''
    const link = await contractFileUrlFor(owner, fileId)
    expect(link).toMatchObject({ ok: true, data: { url: expect.stringContaining('token=') } })
    const res = await fetch(link.ok ? link.data.url : '')
    expect(res.status).toBe(200)
    const u2 = await createTestUser()
    const other = (await createTestAccount(u2.userId, 'Altra')).accountId
    expect((await contractFileUrlFor({ userId: u2.userId, accountId: other, role: grantFor('titolare') }, fileId)).ok).toBe(false)
    expect(await deleteContractFor(owner, id)).toMatchObject({ ok: true })
    expect((await contractFileUrlFor(owner, fileId)).ok).toBe(false)
  })
})

describe('the morning', () => {
  test('alerts once, a task for the owner, one email; the end without renewal makes it expired', async () => {
    const tacit = await made()
    const plain = await made({ title: 'Assistenza annuale', tacitRenewal: false, noticeDays: 0, endsOn: '2027-11-20' })
    // 1 November: 60 days before the end of the first and its cancellation deadline; 19 days before the second.
    const r1 = await runContractsMorning(romeMorning('2027-11-01'))
    expect(r1.alerts).toBe(3)
    const again = await runContractsMorning(romeMorning('2027-11-01'))
    expect(again.alerts).toBe(0)
    const t = await adminDb.select().from(tasks).where(eq(tasks.accountId, accountId))
    expect(t.map(x => x.title).sort()).toEqual(['Contratto in scadenza: Assistenza annuale', 'Contratto in scadenza: Manutenzione caldaia', 'Decidi se disdire: Manutenzione caldaia'])
    expect(t.every(x => x.assignedUserId === owner.userId && x.dueOn === '2027-11-01')).toBe(true)
    const mails = await adminDb.select().from(emailMessages).where(eq(emailMessages.accountId, accountId))
    expect(mails).toHaveLength(1)
    expect(mails[0].subject).toContain('3 avvisi')

    await runContractsMorning(romeMorning('2027-11-21'))
    expect((await one(plain))?.status).toBe('expired')
    // The tacit one is not renewed by itself (choice 4B): after its end it asks to record the renewal.
    await runContractsMorning(romeMorning('2028-01-01'))
    expect((await one(tacit))?.status).toBe('active')
    const keys = (await adminDb.select().from(contractEvents).where(eq(contractEvents.contractId, tacit))).map(e => e.key)
    expect(keys).toContain('renew:2027-12-31')
  })

  test('cancelled contracts and accounts without the module get nothing', async () => {
    const id = await made()
    await cancelContractFor(owner, id, { on: '2027-06-01' })
    expect((await runContractsMorning(romeMorning('2027-12-21'))).alerts).toBe(0)
    await made({ title: 'Altro' })
    await adminDb.execute(`update accounts set modules = modules || '{"contracts": false}'::jsonb where id = '${accountId}'`)
    expect((await runContractsMorning(romeMorning('2027-12-21'))).alerts).toBe(0)
  })
})

describe('reports and automations', () => {
  test('the source "Contratti": annual value of the active ones, by kind', async () => {
    await made()
    await made({ title: 'Assistenza', kind: 'Assistenza', valueCents: 120000, frequency: 'year' })
    const draft = await made({ title: 'Bozza', status: 'draft', valueCents: 999900 })
    expect(draft).toBeTruthy()
    const run = (measure: { ready: string }, split: { field: string }[] = []) =>
      withUserDb(owner.userId, tx =>
        runReport(tx, accountId, { source: 'contracts', measure, split, period: { preset: 'tutto' }, chart: { type: split.length ? 'bar' : 'number' } }, { role: owner.role }),
      )
    expect((await run({ ready: 'active_annual_value' })).rows[0].value).toBe(1800)
    expect((await run({ ready: 'active' })).rows[0].value).toBe(2)
    const byKind = await run({ ready: 'active_annual_value' }, [{ field: 'kind' }])
    expect(byKind.rows.map(r => [r.keys[0], r.value]).sort()).toEqual([
      ['Assistenza', 1200],
      ['Manutenzione', 600],
    ])
  })

  test('"Un contratto sta per finire": the person enters once, and leaves when the contract is renewed', async () => {
    const id = await made()
    const [a] = await adminDb
      .insert(automations)
      .values({
        accountId,
        name: 'Rinnovi',
        kind: 'trigger',
        status: 'active',
        trigger: { type: 'contract_ending', days: 30, kind: null },
        reentry: 'every',
        reentryDays: 1,
        steps: [{ id: 'w', type: 'wait', days: 2 }],
      })
      .returning()
    await runDaily(romeMorning('2027-11-30'))
    expect(await adminDb.select().from(automationEnrollments).where(eq(automationEnrollments.automationId, a.id))).toHaveLength(0)
    await runDaily(romeMorning('2027-12-01'))
    await runDaily(romeMorning('2027-12-01'))
    const list = await adminDb.select().from(automationEnrollments).where(eq(automationEnrollments.automationId, a.id))
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ contactId: anna, context: { contractId: id, endsOn: '2027-12-31' } })
    await renewContractFor(owner, id)
    await runAutomationsOnce({ now: romeMorning('2027-12-04') })
    const [e] = await adminDb.select().from(automationEnrollments).where(eq(automationEnrollments.automationId, a.id))
    expect(e).toMatchObject({ status: 'exited', exitReason: 'Il contratto è stato rinnovato' })
  })

  test('"Crea contratto" from a deal takes its customer and value', async () => {
    const { createDealFor } = await import('@/features/sales/deals')
    const d = await createDealFor(owner, { title: 'Caldaia Rossi', valueCents: 90000, contactId: anna })
    if (!d.ok) throw new Error(d.error)
    const draft = await withUserDb(owner.userId, tx => draftFromDeal(tx, accountId, d.data.id))
    expect(draft).toMatchObject({ title: 'Caldaia Rossi', valueCents: 90000, contactId: anna, dealId: d.data.id, quoteId: null })
  })
})
