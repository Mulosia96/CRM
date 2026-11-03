import { beforeEach, describe, expect, test } from 'vitest'
import { sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withMailDb, withUserDb } from '@/db/client'
import {
  accountOccasions,
  campaigns,
  contacts,
  emailMessages,
  emailSettings,
  emailSuppressions,
  emailTemplates,
  eventPeople,
  events,
  listSubscriptions,
  mailingLists,
  timelineEvents,
} from '@/db/schema'
import { grantFor, type PresetKey } from '@/features/members/permissions'
import { hiddenKinds } from '@/features/timeline/service'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let a: string
let b: string
let ownerB: string
let anna: string
const user: Partial<Record<PresetKey, string>> = {}

/** One row per new table for account `accountId`, in dependency order. */
async function seed(accountId: string, contactId: string) {
  await adminDb.insert(emailSettings).values({ accountId, senderName: 'Pizzeria', replyTo: 'info@example.com' })
  await adminDb.insert(emailTemplates).values({ accountId, name: 'Mio modello', category: 'promozione', subject: 'Ciao', blocks: [] })
  const [list] = await adminDb.insert(mailingLists).values({ accountId, name: 'Newsletter' }).returning({ id: mailingLists.id })
  await adminDb.insert(listSubscriptions).values({ accountId, listId: list.id, contactId, status: 'subscribed', source: 'manual' })
  const [ev] = await adminDb
    .insert(events)
    .values({ accountId, name: 'Fiera', type: 'live', startsOn: '2026-12-01', endsOn: '2026-12-02' })
    .returning({ id: events.id })
  await adminDb.insert(eventPeople).values({ accountId, eventId: ev.id, contactId, status: 'invited' })
  const [c] = await adminDb
    .insert(campaigns)
    .values({ accountId, name: 'Promo', subject: 'Offerta', blocks: [], eventId: ev.id })
    .returning({ id: campaigns.id })
  await adminDb.insert(emailMessages).values({ accountId, campaignId: c.id, contactId, toEmail: 'anna@example.com', kind: 'campaign', subject: 'Offerta' })
  await adminDb.insert(accountOccasions).values({ accountId, name: 'Anniversario', month: 11, day: 15 })
}

beforeEach(async () => {
  await resetDb()
  const oa = await createTestUser()
  a = (await createTestAccount(oa.userId)).accountId
  const ob = await createTestUser()
  ownerB = ob.userId
  b = (await createTestAccount(ob.userId)).accountId
  for (const preset of ['marketing', 'cassa', 'collaboratore'] as const) {
    const u = await createTestUser()
    await memberWithRole(a, u.userId, preset)
    user[preset] = u.userId
  }
  const [c] = await adminDb.insert(contacts).values({ accountId: a, firstName: 'Anna', email: 'anna@example.com' }).returning({ id: contacts.id })
  anna = c.id
  await seed(a, anna)
})

const TABLES = { emailSettings, emailTemplates, mailingLists, listSubscriptions, campaigns, emailMessages, events, eventPeople, accountOccasions }

describe('every new table is separated by account', () => {
  for (const [name, table] of Object.entries(TABLES)) {
    test(`${name}: the other account reads nothing`, async () => {
      expect(await withUserDb(ownerB, tx => tx.select().from(table))).toEqual([])
      expect((await adminDb.select().from(table)).length).toBeGreaterThan(0)
    })
  }

  test('the other account cannot insert rows for this account', async () => {
    await expect(withUserDb(ownerB, tx => tx.insert(mailingLists).values({ accountId: a, name: 'Intrusa' }))).rejects.toThrow()
    await expect(withUserDb(ownerB, tx => tx.insert(campaigns).values({ accountId: a, name: 'Intrusa', subject: 'x', blocks: [] }))).rejects.toThrow()
    await expect(
      withUserDb(ownerB, tx => tx.insert(events).values({ accountId: a, name: 'x', type: 'promo', startsOn: '2026-01-01', endsOn: '2026-01-01' })),
    ).rejects.toThrow()
  })
})

describe('roles', () => {
  test('marketing reads campaigns and lists, the cash desk reads neither', async () => {
    expect(await withUserDb(user.marketing!, tx => tx.select().from(campaigns))).toHaveLength(1)
    expect(await withUserDb(user.marketing!, tx => tx.select().from(mailingLists))).toHaveLength(1)
    expect(await withUserDb(user.cassa!, tx => tx.select().from(campaigns))).toEqual([])
    expect(await withUserDb(user.cassa!, tx => tx.select().from(mailingLists))).toEqual([])
  })

  test('nobody reads or writes the address blocklist, not even the owner', async () => {
    await adminDb.insert(emailSuppressions).values({ email: 'rimbalzo@example.com', reason: 'hard_bounce' })
    expect(await withUserDb(user.collaboratore!, tx => tx.select().from(emailSuppressions))).toEqual([])
    await expect(
      withUserDb(user.collaboratore!, tx => tx.insert(emailSuppressions).values({ email: 'x@example.com', reason: 'hard_bounce' })),
    ).rejects.toThrow()
  })
})

describe('the mail role works for one account at a time', () => {
  test('withMailDb reads the campaigns of its account only', async () => {
    expect(await withMailDb(a, tx => tx.select().from(campaigns))).toHaveLength(1)
    expect(await withMailDb(b, tx => tx.select().from(campaigns))).toEqual([])
  })

  test('withMailDb reads the blocklist and the contacts of its account', async () => {
    await adminDb.insert(emailSuppressions).values({ email: 'rimbalzo@example.com', reason: 'hard_bounce' })
    expect(await withMailDb(a, tx => tx.select().from(emailSuppressions))).toHaveLength(1)
    expect(await withMailDb(a, tx => tx.select({ id: contacts.id }).from(contacts))).toEqual([{ id: anna }])
    expect(await withMailDb(b, tx => tx.select({ id: contacts.id }).from(contacts))).toEqual([])
  })
})

describe('emails received in the history', () => {
  test('only roles that see campaigns read them, also asking the database', async () => {
    await adminDb.insert(timelineEvents).values([
      { accountId: a, entityType: 'contact', entityId: anna, kind: 'email_sent', data: { campaign: 'Promo' } },
      { accountId: a, entityType: 'contact', entityId: anna, kind: 'email_single', data: { subject: 'Preventivo' } },
      { accountId: a, entityType: 'contact', entityId: anna, kind: 'note', data: { text: 'Ciao' } },
    ])
    const kinds = (preset: PresetKey) =>
      withUserDb(user[preset]!, async tx => (await tx.select({ kind: timelineEvents.kind }).from(timelineEvents)).map(e => e.kind).sort())
    expect(await kinds('marketing')).toEqual(['email_sent', 'email_single', 'note'])
    expect(await kinds('cassa')).toEqual(['note'])
  })

  test('hiddenKinds hides them from a role without campaigns.view', () => {
    expect(hiddenKinds(grantFor('cassa'))).toEqual(expect.arrayContaining(['email_sent', 'email_single']))
    expect(hiddenKinds(grantFor('marketing'))).not.toContain('email_sent')
  })
})

test('a subscription is unique per list and person', async () => {
  const [list] = await adminDb
    .select({ id: mailingLists.id })
    .from(mailingLists)
    .where(sql`${mailingLists.accountId} = ${a}`)
  await expect(
    adminDb.insert(listSubscriptions).values({ accountId: a, listId: list.id, contactId: anna, status: 'pending', source: 'form' }),
  ).rejects.toThrow()
})

test('only the system changes the suspension of the sends, not even the owner', async () => {
  const owner = (await adminDb.execute<{ user_id: string }>(sql`select user_id from memberships where account_id = ${a} limit 1`))[0].user_id
  const asOwner = { userId: owner, accountId: a, role: grantFor('titolare') }
  await expect(
    withUserDb(asOwner.userId, tx => tx.update(emailSettings).set({ suspendedAt: null, suspendedReason: 'mio' }).where(sql`${emailSettings.accountId} = ${a}`)),
  ).rejects.toThrow()
  await withUserDb(asOwner.userId, tx => tx.update(emailSettings).set({ senderName: 'Pizzeria Da Lucia' }).where(sql`${emailSettings.accountId} = ${a}`))
  await withMailDb(a, tx => tx.update(emailSettings).set({ suspendedAt: new Date(), suspendedReason: 'Troppe segnalazioni' }))
  const [row] = await adminDb.select().from(emailSettings).where(sql`${emailSettings.accountId} = ${a}`)
  expect(row).toMatchObject({ senderName: 'Pizzeria Da Lucia', suspendedReason: 'Troppe segnalazioni' })
})
