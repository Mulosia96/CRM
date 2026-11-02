import { grantFor } from '@/features/members/permissions'
import { beforeEach, expect, test } from 'vitest'
import { eq, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { contacts, loyaltyCards, orders } from '@/db/schema'
import { createCompanyFor } from '@/features/companies/service'
import { createContactFor } from '@/features/contacts/service'
import { recordConsentFor } from '@/features/gdpr/consents'
import { homeStats } from '@/features/home/stats'
import { saveSegmentFor } from '@/features/segments/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let ctx: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
})

async function contact(name: string) {
  const r = await createContactFor(ctx, { firstName: name })
  if (!r.ok) throw new Error(r.error)
  return r.data.id
}

const stats = () => withUserDb(ctx.userId, tx => homeStats(tx, ctx.accountId))

test('a contact created at 00:30 on the 1st (Rome) counts in the new month', async () => {
  const id = await contact('Anna')
  // 1st of the current month, 00:30 in Rome (22:30 or 23:30 UTC of the previous day)
  await adminDb
    .update(contacts)
    .set({ createdAt: sql`(date_trunc('month', now() at time zone 'Europe/Rome') + interval '30 minutes') at time zone 'Europe/Rome'` })
    .where(eq(contacts.id, id))
  const old = await contact('Bruno')
  await adminDb
    .update(contacts)
    .set({ createdAt: sql`(date_trunc('month', now() at time zone 'Europe/Rome') - interval '30 minutes') at time zone 'Europe/Rome'` })
    .where(eq(contacts.id, old))
  expect((await stats()).newContactsThisMonth).toBe(1)
})

test('contacts in the trash do not count', async () => {
  await contact('Anna')
  const gone = await contact('Bruno')
  await adminDb.update(contacts).set({ deletedAt: new Date() }).where(eq(contacts.id, gone))
  expect(await stats()).toMatchObject({ contacts: 1 })
})

test('totals, sources, consents and segments', async () => {
  const a = await contact('Anna')
  await contact('Bruno')
  await createCompanyFor(ctx, { name: 'Rossi srl' })
  await recordConsentFor(ctx, a, 'email_marketing', 'granted', 'Modulo')
  await saveSegmentFor(ctx, { name: 'Tutti', objectType: 'contact', kind: 'dynamic', definition: { match: 'all', conditions: [] } })
  const s = await stats()
  expect(s).toMatchObject({ contacts: 2, companies: 1, withEmailConsent: 1 })
  expect(s.bySource).toEqual([{ source: 'manual', count: 2 }])
  expect(s.segments).toEqual([expect.objectContaining({ name: 'Tutti', count: 2 })])
})

test('sales this month count completed orders of the Rome month; members count the cards', async () => {
  const anna = await contact('Anna')
  const monthStart = await adminDb.execute<{ t: Date }>(sql`select (date_trunc('month', now() at time zone 'Europe/Rome')) at time zone 'Europe/Rome' as t`)
  const start = new Date(monthStart[0].t)
  const add = (cents: number, status: 'completed' | 'pending', orderedAt: Date) =>
    adminDb.insert(orders).values({ accountId: ctx.accountId, contactId: anna, channel: 'banco', status, totalCents: cents, paidCents: cents, orderedAt })
  await add(1500, 'completed', new Date(start.getTime() + 30 * 60_000)) // 00:30 of the 1st in Rome
  await add(700, 'completed', new Date())
  await add(9900, 'pending', new Date())
  await add(4400, 'completed', new Date(start.getTime() - 30 * 60_000)) // 23:30 of the last day of last month
  await adminDb.insert(loyaltyCards).values({ accountId: ctx.accountId, contactId: anna, enrolledVia: 'cassa' })
  expect(await stats()).toMatchObject({ salesThisMonthCents: 2200, loyaltyMembers: 1 })
})
