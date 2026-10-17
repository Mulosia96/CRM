import { sql } from 'drizzle-orm'
import { check, jsonb, pgPolicy, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { authenticatedRole, authUsers } from 'drizzle-orm/supabase'
import { isMemberOf, isOwnerOf } from './_policies'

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
    pgPolicy('accounts_select', { for: 'select', to: authenticatedRole, using: isMemberOf(t.id) }),
    pgPolicy('accounts_update', {
      for: 'update',
      to: authenticatedRole,
      using: isOwnerOf(t.id),
      withCheck: isOwnerOf(t.id),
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
    pgPolicy('memberships_select', { for: 'select', to: authenticatedRole, using: isMemberOf(t.accountId) }),
    pgPolicy('memberships_insert', { for: 'insert', to: authenticatedRole, withCheck: isOwnerOf(t.accountId) }),
    pgPolicy('memberships_update', {
      for: 'update',
      to: authenticatedRole,
      using: isOwnerOf(t.accountId),
      withCheck: isOwnerOf(t.accountId),
    }),
    pgPolicy('memberships_delete', { for: 'delete', to: authenticatedRole, using: isOwnerOf(t.accountId) }),
  ],
).enableRLS()
