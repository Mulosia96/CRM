import { beforeEach, describe, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { catalogItems, contacts, deals, quoteLines, quotes, reminders, roles, salesPipelines, salesStages } from '@/db/schema'
import { PRESETS } from '@/features/members/permissions'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

// Plan tappa 7, Task 1 and Review Focus 4: sales rows are separated by account and follow the 'sales' area.

let a: string
let ownerA: string
let ownerB: string
let collab: string
let cassa: string
let reader: string
let dealA: string
let contactA: string

beforeEach(async () => {
  await resetDb()
  ownerA = (await createTestUser()).userId
  a = (await createTestAccount(ownerA)).accountId
  ownerB = (await createTestUser()).userId
  await createTestAccount(ownerB)
  collab = (await createTestUser()).userId
  await memberWithRole(a, collab, 'collaboratore')
  cassa = (await createTestUser()).userId
  await memberWithRole(a, cassa, 'cassa')
  reader = (await createTestUser()).userId
  await memberWithRole(a, reader, 'sola_lettura')
  const [p] = await adminDb.select().from(salesPipelines).where(eq(salesPipelines.accountId, a))
  const [s] = await adminDb.select().from(salesStages).where(eq(salesStages.pipelineId, p.id)).orderBy(salesStages.position)
  const [c] = await adminDb.insert(contacts).values({ accountId: a, firstName: 'Anna', email: 'anna@example.com' }).returning({ id: contacts.id })
  contactA = c.id
  const [d] = await adminDb
    .insert(deals)
    .values({ accountId: a, pipelineId: p.id, stageId: s.id, title: 'Cucina Rossi', valueCents: 500000, contactId: contactA, createdBy: ownerA })
    .returning({ id: deals.id })
  dealA = d.id
  await adminDb.insert(catalogItems).values({ accountId: a, name: 'Ora di lavoro', unitPriceCents: 4000, unit: 'ora' })
  const [q] = await adminDb.insert(quotes).values({ accountId: a, dealId: dealA, contactId: contactA, createdBy: ownerA }).returning({ id: quotes.id })
  await adminDb.insert(quoteLines).values({ accountId: a, quoteId: q.id, name: 'Ora di lavoro', quantity: '2', unitPriceCents: 4000 })
})

describe('every account starts with the pipeline "Vendite"', () => {
  test('five stages, from "Nuovo contatto" to "Vinta" and "Persa"', async () => {
    const stages = await withUserDb(ownerA, tx => tx.select().from(salesStages).orderBy(salesStages.position))
    expect(stages.map(s => [s.name, s.kind])).toEqual([
      ['Nuovo contatto', 'open'],
      ['Preventivo inviato', 'open'],
      ['In trattativa', 'open'],
      ['Vinta', 'won'],
      ['Persa', 'lost'],
    ])
  })
})

describe('sales rows are separated by account', () => {
  for (const [name, table] of Object.entries({ salesPipelines, salesStages, deals, catalogItems, quotes, quoteLines })) {
    test(`${name}: the other account reads nothing`, async () => {
      const mine = await withUserDb(ownerA, tx => tx.select().from(table))
      expect(mine.length).toBeGreaterThan(0)
      const theirs = await withUserDb(ownerB, tx => tx.select().from(table))
      expect(theirs.every(r => (r as { accountId: string }).accountId !== a)).toBe(true)
    })
  }

  test('the other account cannot move a deal of this account', async () => {
    const changed = await withUserDb(ownerB, tx => tx.update(deals).set({ title: 'x' }).where(eq(deals.id, dealA)).returning())
    expect(changed).toEqual([])
  })
})

describe('the area "Trattative e preventivi"', () => {
  test('the ready-made roles in the database are the same as in the code', async () => {
    const rows = await adminDb.select().from(roles).where(eq(roles.accountId, a))
    for (const r of rows) {
      if (!r.preset) continue
      expect(r.permissions).toEqual(PRESETS[r.preset as keyof typeof PRESETS].permissions)
    }
  })

  test('the cash desk sees no deal or quote, but sees the products to put them in the orders (tappa 10)', async () => {
    for (const table of [deals, quotes, quoteLines, salesPipelines]) {
      expect(await withUserDb(cassa, tx => tx.select().from(table))).toEqual([])
    }
    const seen = await withUserDb(cassa, tx => tx.select().from(catalogItems))
    expect(seen.every(i => i.accountId === a)).toBe(true)
    expect(await withUserDb(cassa, tx => tx.update(catalogItems).set({ name: 'x' }).returning())).toEqual([])
  })

  test('read only sees the deals but cannot change them', async () => {
    expect(await withUserDb(reader, tx => tx.select().from(deals))).toHaveLength(1)
    expect(await withUserDb(reader, tx => tx.update(deals).set({ title: 'x' }).where(eq(deals.id, dealA)).returning())).toEqual([])
  })

  test('a collaborator changes deals but not the pipelines (settings)', async () => {
    expect(await withUserDb(collab, tx => tx.update(deals).set({ title: 'Cucina Rossi 2' }).where(eq(deals.id, dealA)).returning())).toHaveLength(1)
    expect(await withUserDb(collab, tx => tx.update(salesPipelines).set({ name: 'x' }).returning())).toEqual([])
  })
})

describe('reminders', () => {
  test('seen by who made them, who they are assigned to, and who sees what they are linked to', async () => {
    // A private reminder of the owner, not linked to anything.
    await withUserDb(ownerA, tx => tx.insert(reminders).values({ accountId: a, title: 'Banca', dueOn: '2026-12-01', createdBy: ownerA }))
    // Assigned to the cash desk, linked to a deal: the cash desk sees it because it is theirs.
    await withUserDb(ownerA, tx =>
      tx.insert(reminders).values({ accountId: a, title: 'Chiama Rossi', dueOn: '2026-12-01', createdBy: ownerA, assignedUserId: cassa, dealId: dealA }),
    )
    // Linked to a deal: the collaborator sees it (sales.view).
    await withUserDb(ownerA, tx =>
      tx.insert(reminders).values({ accountId: a, title: 'Preventivo Rossi', dueOn: '2026-12-02', createdBy: ownerA, dealId: dealA }),
    )

    const titles = async (u: string) => (await withUserDb(u, tx => tx.select({ t: reminders.title }).from(reminders))).map(r => r.t).sort()
    expect(await titles(ownerA)).toEqual(['Banca', 'Chiama Rossi', 'Preventivo Rossi'])
    expect(await titles(collab)).toEqual(['Chiama Rossi', 'Preventivo Rossi'])
    expect(await titles(cassa)).toEqual(['Chiama Rossi'])
    expect(await titles(ownerB)).toEqual([])
  })

  test('nobody writes a reminder in the name of someone else, nor linked to what they cannot see', async () => {
    await expect(withUserDb(collab, tx => tx.insert(reminders).values({ accountId: a, title: 'x', dueOn: '2026-12-01', createdBy: ownerA }))).rejects.toThrow()
    await expect(
      withUserDb(cassa, tx => tx.insert(reminders).values({ accountId: a, title: 'x', dueOn: '2026-12-01', createdBy: cassa, dealId: dealA })),
    ).rejects.toThrow()
  })

  test('only the owner of the account or who made it deletes a reminder', async () => {
    const [r] = await withUserDb(ownerA, tx =>
      tx
        .insert(reminders)
        .values({ accountId: a, title: 'Chiama', dueOn: '2026-12-01', createdBy: ownerA, contactId: contactA })
        .returning({ id: reminders.id }),
    )
    expect(await withUserDb(collab, tx => tx.delete(reminders).where(eq(reminders.id, r.id)).returning())).toEqual([])
    expect(
      await withUserDb(ownerA, tx =>
        tx
          .delete(reminders)
          .where(and(eq(reminders.id, r.id)))
          .returning(),
      ),
    ).toHaveLength(1)
  })
})
