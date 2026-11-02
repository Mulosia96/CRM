import { beforeEach, describe, expect, test } from 'vitest'
import { and, eq, sql } from 'drizzle-orm'
import { withUserDb } from '@/db/client'
import { adminDb } from '@/db/admin'
import { accounts, memberships, roles } from '@/db/schema'
import { createTestAccount, createTestUser, resetDb, memberWithRole } from './helpers'

describe('account isolation (RLS)', () => {
  let a: { userId: string }
  let b: { userId: string }
  let accountA: string
  let accountB: string

  beforeEach(async () => {
    await resetDb()
    a = await createTestUser()
    b = await createTestUser()
    accountA = (await createTestAccount(a.userId, 'Pizzeria A')).accountId
    accountB = (await createTestAccount(b.userId, 'Bottega B')).accountId
  })

  test('user sees only accounts they belong to', async () => {
    const rows = await withUserDb(a.userId, tx => tx.select().from(accounts))
    expect(rows.map(r => r.id)).toEqual([accountA])
  })

  test('user cannot update an account they do not belong to', async () => {
    await withUserDb(a.userId, tx => tx.update(accounts).set({ name: 'x' }).where(eq(accounts.id, accountB)))
    const [row] = await adminDb.select().from(accounts).where(eq(accounts.id, accountB))
    expect(row.name).not.toBe('x')
  })

  test('collaborator cannot add members', async () => {
    const c = await createTestUser()
    await memberWithRole(accountA, c.userId, 'collaboratore')
    const intruder = await createTestUser()
    const [{ id: ownerRoleA }] = await adminDb
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.accountId, accountA), eq(roles.preset, 'titolare')))
    await expect(
      withUserDb(c.userId, tx => tx.insert(memberships).values({ accountId: accountA, userId: intruder.userId, roleId: ownerRoleA })),
    ).rejects.toThrow()
  })

  test('create_account_with_owner makes caller owner', async () => {
    const id = await withUserDb(a.userId, async tx => {
      const res = await tx.execute<{ id: string }>(sql`select public.create_account_with_owner('Nuova attività') as id`)
      return res[0].id
    })
    const [m] = await adminDb
      .select({ userId: memberships.userId, preset: roles.preset })
      .from(memberships)
      .innerJoin(roles, eq(roles.id, memberships.roleId))
      .where(eq(memberships.accountId, id))
    expect(m).toEqual({ userId: a.userId, preset: 'titolare' })
  })

  test('row policies check membership once per query, not once per row', async () => {
    // A per-row call such as is_member(account_id) made a 25.000-row list take over a second.
    const rows = await adminDb.execute<{ tablename: string; policyname: string }>(
      sql`select tablename, policyname from pg_policies
          where schemaname = 'public' and tablename <> 'accounts'
            and (coalesce(qual, '') ~ 'is_(member|owner)\\(' or coalesce(with_check, '') ~ 'is_(member|owner)\\(')`,
    )
    expect([...rows]).toEqual([])
  })

  test('every table in public schema has RLS enabled', async () => {
    const rows = await adminDb.execute(sql`select tablename from pg_tables where schemaname='public' and rowsecurity=false`)
    expect([...rows]).toEqual([])
  })
})
