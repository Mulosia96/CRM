import { sql, type SQL } from 'drizzle-orm'
import { pgPolicy, type AnyPgColumn } from 'drizzle-orm/pg-core'
import { authenticatedRole } from 'drizzle-orm/supabase'

/**
 * "This row belongs to one of my accounts". The subquery runs once per query;
 * a per-row function call (is_member(account_id)) made large lists slow.
 */
export const isMemberOf = (accountId: AnyPgColumn): SQL => sql`${accountId} in (select public.member_account_ids())`
export const isOwnerOf = (accountId: AnyPgColumn): SQL => sql`${accountId} in (select public.owner_account_ids())`

/** Standard RLS for account data: members of the account can read and write its rows. */
export function memberPolicies(table: string, accountId: AnyPgColumn) {
  const member = isMemberOf(accountId)
  return [
    pgPolicy(`${table}_select`, { for: 'select', to: authenticatedRole, using: member }),
    pgPolicy(`${table}_insert`, { for: 'insert', to: authenticatedRole, withCheck: member }),
    pgPolicy(`${table}_update`, { for: 'update', to: authenticatedRole, using: member, withCheck: member }),
    pgPolicy(`${table}_delete`, { for: 'delete', to: authenticatedRole, using: member }),
  ]
}
