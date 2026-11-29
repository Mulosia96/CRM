import { sql } from 'drizzle-orm'
import { index, pgPolicy, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core'
import { authenticatedRole, authUsers } from 'drizzle-orm/supabase'
import { isMemberOf, isOwnerOf } from './_policies'
import { accounts } from './accounts'

/** Who runs the platform (Simone): the panel and the support access (plan tappa 8, Tasks 8 and 9). Added by hand. */
export const platformAdmins = pgTable(
  'platform_admins',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [pgPolicy('platform_admins_select', { for: 'select', to: authenticatedRole, using: sql`${t.userId} = (select auth.uid())` })],
).enableRLS()

/**
 * The owner lets the support in for a while (plan tappa 8, Task 8): until `expiresAt`, unless revoked before.
 * While it lasts the platform admins work in the account with the "Assistenza" role (no export, no delete).
 */
export const supportGrants = pgTable(
  'support_grants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    grantedBy: uuid('granted_by').references(() => authUsers.id, { onDelete: 'set null' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    index('support_grants_account_idx').on(t.accountId, t.expiresAt),
    pgPolicy('support_grants_select', { for: 'select', to: authenticatedRole, using: isMemberOf(t.accountId) }),
    pgPolicy('support_grants_insert', { for: 'insert', to: authenticatedRole, withCheck: isOwnerOf(t.accountId) }),
    pgPolicy('support_grants_update', { for: 'update', to: authenticatedRole, using: isOwnerOf(t.accountId), withCheck: isOwnerOf(t.accountId) }),
  ],
).enableRLS()
