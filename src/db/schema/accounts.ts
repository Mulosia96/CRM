import { sql } from 'drizzle-orm'
import { check, jsonb, pgPolicy, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { authenticatedRole, authUsers } from 'drizzle-orm/supabase'

export type Modules = { loyalty: boolean; orders: boolean; sales: boolean; campaigns: boolean; events: boolean }

export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    businessType: text('business_type'),
    sellsTo: text('sells_to').$type<'people' | 'companies' | 'both'>(),
    modules: jsonb('modules').$type<Modules>().notNull().default(sql`'{}'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    check('accounts_sells_to_check', sql`${t.sellsTo} in ('people','companies','both')`),
    pgPolicy('accounts_select', { for: 'select', to: authenticatedRole, using: sql`public.is_member(${t.id})` }),
    pgPolicy('accounts_update', {
      for: 'update',
      to: authenticatedRole,
      using: sql`public.is_owner(${t.id})`,
      withCheck: sql`public.is_owner(${t.id})`,
    }),
  ],
).enableRLS()

export const memberships = pgTable(
  'memberships',
  {
    accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => authUsers.id, { onDelete: 'cascade' }),
    role: text('role').$type<'owner' | 'collaborator'>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    primaryKey({ columns: [t.accountId, t.userId] }),
    check('memberships_role_check', sql`${t.role} in ('owner','collaborator')`),
    pgPolicy('memberships_select', { for: 'select', to: authenticatedRole, using: sql`public.is_member(${t.accountId})` }),
    pgPolicy('memberships_insert', { for: 'insert', to: authenticatedRole, withCheck: sql`public.is_owner(${t.accountId})` }),
    pgPolicy('memberships_update', {
      for: 'update',
      to: authenticatedRole,
      using: sql`public.is_owner(${t.accountId})`,
      withCheck: sql`public.is_owner(${t.accountId})`,
    }),
    pgPolicy('memberships_delete', { for: 'delete', to: authenticatedRole, using: sql`public.is_owner(${t.accountId})` }),
  ],
).enableRLS()
