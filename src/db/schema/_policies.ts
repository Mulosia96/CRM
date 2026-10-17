import { sql } from 'drizzle-orm'
import { pgPolicy, type AnyPgColumn } from 'drizzle-orm/pg-core'
import { authenticatedRole } from 'drizzle-orm/supabase'

/** Standard RLS for account data: members of the account can read and write its rows. */
export function memberPolicies(table: string, accountId: AnyPgColumn) {
  const member = sql`public.is_member(${accountId})`
  return [
    pgPolicy(`${table}_select`, { for: 'select', to: authenticatedRole, using: member }),
    pgPolicy(`${table}_insert`, { for: 'insert', to: authenticatedRole, withCheck: member }),
    pgPolicy(`${table}_update`, { for: 'update', to: authenticatedRole, using: member, withCheck: member }),
    pgPolicy(`${table}_delete`, { for: 'delete', to: authenticatedRole, using: member }),
  ]
}
