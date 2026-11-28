import { beforeEach, describe, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import {
  automationEnrollments,
  automations,
  automationSignals,
  automationStepRuns,
  consents,
  contacts,
  emailMessages,
  listSubscriptions,
  mailingLists,
  notifications,
} from '@/db/schema'
import { restoreFromTrashFor, softDeleteFor } from '@/features/bulk-ops/service'
import { mergeContactsFor } from '@/features/contacts/merge'
import { oneClickUnsubscribe } from '@/features/email/unsubscribe'
import { signToken } from '@/features/email/tokens'
import { currentConsentStatus } from '@/features/gdpr/consents'
import { erasePersonFor } from '@/features/gdpr/erase'
import { exportPersonFor } from '@/features/gdpr/person-export'
import { grantFor } from '@/features/members/permissions'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let owner: ServiceCtx
let accountId: string
let first: string
let second: string
const T0 = new Date('2026-12-01T09:00:00Z')

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  accountId = (await createTestAccount(o.userId, 'Pizzeria Da Lucia')).accountId
  owner = { userId: o.userId, accountId, role: grantFor('titolare') }
  const make = async (name: string) =>
    (
      await adminDb
        .insert(automations)
        .values({ accountId, name, kind: 'trigger', status: 'active', trigger: { type: 'first_order' }, steps: [{ id: 's1', type: 'wait', days: 1 }] })
        .returning()
    )[0].id
  first = await make('Benvenuto')
  second = await make('Compleanno')
})

async function person(name: string) {
  const [c] = await adminDb
    .insert(contacts)
    .values({ accountId, firstName: name, email: `${name.toLowerCase()}@example.com` })
    .returning()
  await adminDb.insert(consents).values({ accountId, contactId: c.id, purpose: 'email_marketing', status: 'granted', source: 'x', noticeText: 'x' })
  return c.id
}

async function inside(automationId: string, contactId: string, steps: string[] = [], extra: Partial<typeof automationEnrollments.$inferInsert> = {}) {
  const [e] = await adminDb
    .insert(automationEnrollments)
    .values({ accountId, automationId, contactId, entryKey: 'once', via: 'other', enteredAt: T0, wakeAt: T0, ...extra })
    .returning()
  for (const s of steps) await adminDb.insert(automationStepRuns).values({ enrollmentId: e.id, stepId: s, accountId, outcome: 'done' })
  return e.id
}
const entriesOf = (contactId: string) => adminDb.select().from(automationEnrollments).where(eq(automationEnrollments.contactId, contactId))

describe('privacy of the automations', () => {
  test('right to be forgotten: entries, steps done, signals and notices about the person go', async () => {
    const anna = await person('Anna')
    const e = await inside(first, anna, ['s1'])
    await adminDb.insert(automationSignals).values({ accountId, kind: 'first_order', contactId: anna })
    await adminDb.insert(notifications).values({ accountId, userId: owner.userId, title: 'x', body: 'Chiama Anna', contactId: anna })
    expect(await erasePersonFor(owner, anna)).toMatchObject({ ok: true })
    expect(await entriesOf(anna)).toEqual([])
    expect(await adminDb.select().from(automationStepRuns).where(eq(automationStepRuns.enrollmentId, e))).toEqual([])
    expect(await adminDb.select().from(automationSignals).where(eq(automationSignals.contactId, anna))).toEqual([])
    expect(await adminDb.select().from(notifications).where(eq(notifications.accountId, accountId))).toEqual([])
  })

  test('export of the person: their automations, for who sees them', async () => {
    const anna = await person('Anna')
    await inside(first, anna)
    const r = await exportPersonFor(owner, anna)
    if (!r.ok) throw new Error(r.error)
    expect(JSON.parse(r.data.json).automazioni).toEqual([
      { automazione: 'Benvenuto', entrataIl: T0.toISOString(), stato: 'Dentro', motivoUscita: null, finitaIl: null },
    ])
  })

  test('merge: one entry per automation, the one further on, with the steps of both; the other moves over', async () => {
    const keep = await person('Anna')
    const dup = await person('Anna Bis')
    const k = await inside(first, keep, ['a'])
    await inside(first, dup, ['a', 'b'], { nextStepId: 'c' })
    await inside(second, dup, ['x'])
    expect(await mergeContactsFor(owner, keep, dup)).toMatchObject({ ok: true })
    const mine = await entriesOf(keep)
    expect(mine).toHaveLength(2)
    expect(mine.find(e => e.automationId === first)).toMatchObject({ id: k, status: 'active', nextStepId: 'c' })
    const runs = await adminDb.select({ s: automationStepRuns.stepId }).from(automationStepRuns).where(eq(automationStepRuns.enrollmentId, k))
    expect(runs.map(r => r.s).sort()).toEqual(['a', 'b'])
    expect(await entriesOf(dup)).toEqual([])
  })

  test('merge: an exit for unsubscription always wins', async () => {
    const keep = await person('Anna')
    const dup = await person('Anna Bis')
    await inside(first, keep, ['a', 'b', 'c'])
    await inside(first, dup, [], { status: 'exited', exitReason: 'Disiscritta', finishedAt: T0 })
    await mergeContactsFor(owner, keep, dup)
    expect((await entriesOf(keep))[0]).toMatchObject({ status: 'exited', exitReason: 'Disiscritta' })
  })

  test('trash: out of the automations; restored, the person does not enter again by itself', async () => {
    const anna = await person('Anna')
    await inside(first, anna)
    expect(await softDeleteFor(owner, 'contact', [anna])).toMatchObject({ ok: true })
    expect((await entriesOf(anna))[0]).toMatchObject({ status: 'exited', exitReason: 'Nel cestino' })
    expect(await restoreFromTrashFor(owner, 'contact', [anna])).toMatchObject({ ok: true })
    expect((await entriesOf(anna))[0]).toMatchObject({ status: 'exited' })
  })

  test('one click unsubscribe from an automation email: out of every automation; the start list is left', async () => {
    const anna = await person('Anna')
    const [list] = await adminDb.insert(mailingLists).values({ accountId, name: 'Newsletter' }).returning()
    await adminDb.insert(listSubscriptions).values({ accountId, listId: list.id, contactId: anna, status: 'subscribed', source: 'manual' })
    const e = await inside(first, anna, [], { via: 'list', listId: list.id })
    await inside(second, anna)
    const [m] = await adminDb
      .insert(emailMessages)
      .values({
        accountId,
        automationId: first,
        enrollmentId: e,
        stepId: 's1',
        contactId: anna,
        toEmail: 'anna@example.com',
        kind: 'automation',
        subject: 'x',
        status: 'sent',
      })
      .returning()
    expect(await oneClickUnsubscribe(signToken({ m: m.id, p: 'u' }))).toMatchObject({ ok: true })
    expect((await entriesOf(anna)).map(x => [x.status, x.exitReason])).toEqual([
      ['exited', 'Disiscritta'],
      ['exited', 'Disiscritta'],
    ])
    const [sub] = await adminDb
      .select()
      .from(listSubscriptions)
      .where(and(eq(listSubscriptions.contactId, anna), eq(listSubscriptions.listId, list.id)))
    expect(sub.status).toBe('unsubscribed')
    // The general consent stays: the person left only the list the automation started from.
    expect(await currentConsentStatus(adminDb as never, accountId, anna, 'email_marketing')).toBe('granted')
  })
})
