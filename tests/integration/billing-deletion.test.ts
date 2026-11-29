import { grantFor } from '@/features/members/permissions'
import { beforeEach, describe, expect, test } from 'vitest'
import { and, eq, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { authUsers } from 'drizzle-orm/supabase'
import { deletedAccounts, emailMessages, subscriptions } from '@/db/schema'
import { romeMidnightAfter } from '@/features/billing/apply'
import { warnDeletion } from '@/features/billing/daily'
import { deleteExpiredAccounts } from '@/features/billing/deletion'
import { fakeCheckout, fakePortal } from '@/features/billing/fake'
import { accountWritable } from '@/features/billing/writable'
import { createContactFor } from '@/features/contacts/service'
import { createSiteKeyFor } from '@/features/sites/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let ctx: ServiceCtx
let other: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
  const o = await createTestUser()
  other = { userId: o.userId, accountId: (await createTestAccount(o.userId)).accountId, role: grantFor('titolare') }
})

const sub = async () => (await adminDb.select().from(subscriptions).where(eq(subscriptions.accountId, ctx.accountId)))[0]

/** Rows with this account_id in every table of the database that has the column. */
async function rowsLeft(accountId: string): Promise<Record<string, number>> {
  const tables = (await adminDb.execute<{ table_name: string }>(sql`
    select c.table_name from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'account_id' and c.table_name <> 'deleted_accounts'`)) as unknown as { table_name: string }[]
  const left: Record<string, number> = {}
  for (const { table_name } of tables) {
    const [{ n }] = (await adminDb.execute<{ n: number }>(
      sql`select count(*)::int as n from ${sql.identifier(table_name)} where account_id = ${accountId}::uuid`,
    )) as unknown as { n: number }[]
    if (n > 0) left[table_name] = n
  }
  return left
}

async function cancelAndEnd() {
  await fakeCheckout(ctx.accountId, 'base', 'month', 'card')
  await createContactFor(ctx, { firstName: 'Anna', email: 'anna@example.com' })
  const k = await createSiteKeyFor(ctx, 'Sito')
  if (!k.ok) throw new Error(k.error)
  await fakePortal(ctx.accountId, { kind: 'cancel' })
  await fakePortal(ctx.accountId, { kind: 'end' })
}

describe('cancellation and deletion', () => {
  test('after the end: read-only for 30 days, warned 7 and 1 days before, then nothing of the account is left', async () => {
    await cancelAndEnd()
    const s = await sub()
    expect(s.status).toBe('cancelled')
    expect(await accountWritable(ctx.accountId)).toBe(false)

    await adminDb
      .update(subscriptions)
      .set({ deleteAfter: romeMidnightAfter(new Date(), 7) })
      .where(eq(subscriptions.accountId, ctx.accountId))
    expect(await warnDeletion(new Date())).toBe(1)
    const mails = await adminDb
      .select()
      .from(emailMessages)
      .where(and(eq(emailMessages.accountId, ctx.accountId), eq(emailMessages.kind, 'system')))
    expect(mails.map(m => m.subject)).toContain('Tra 7 giorni si cancellano i dati del CRM')

    await adminDb
      .update(subscriptions)
      .set({ deleteAfter: new Date(Date.now() - 1000) })
      .where(eq(subscriptions.accountId, ctx.accountId))
    expect(await deleteExpiredAccounts(new Date())).toBe(1)
    expect(await rowsLeft(ctx.accountId)).toEqual({})
    expect(await adminDb.select().from(deletedAccounts)).toMatchObject([{ accountId: ctx.accountId, planKey: 'base' }])
    // The person stays (they may work in other businesses); the other account is untouched.
    expect(await adminDb.select().from(authUsers).where(eq(authUsers.id, ctx.userId))).toHaveLength(1)
    expect(Object.keys(await rowsLeft(other.accountId)).length).toBeGreaterThan(0)
  })

  test('"Riattiva" before the deletion starts again from where the account was', async () => {
    await cancelAndEnd()
    await fakeCheckout(ctx.accountId, 'pro', 'year', 'card')
    expect(await sub()).toMatchObject({ status: 'active', planKey: 'pro', deleteAfter: null, cancelAt: null })
    expect(await accountWritable(ctx.accountId)).toBe(true)
    await adminDb.update(subscriptions).set({ deleteAfter: null }).where(eq(subscriptions.accountId, ctx.accountId))
    expect(await deleteExpiredAccounts(new Date())).toBe(0)
    expect((await rowsLeft(ctx.accountId)).contacts).toBe(1)
  })
})
