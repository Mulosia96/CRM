import { sql, type SQL } from 'drizzle-orm'
import { pgPolicy, pgRole, type AnyPgColumn } from 'drizzle-orm/pg-core'
import { authenticatedRole } from 'drizzle-orm/supabase'

/** Role used by requests of connected sites (created in migration 0016_site_role). */
export const siteRole = pgRole('crm_site').existing()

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

/**
 * Settings-like tables: members read, only owners write. The app checks the same rule
 * ('manage_settings'); this makes the database refuse it too, whoever connects.
 */
export function ownerWritePolicies(table: string, accountId: AnyPgColumn) {
  const member = isMemberOf(accountId)
  const owner = isOwnerOf(accountId)
  return [
    pgPolicy(`${table}_select`, { for: 'select', to: authenticatedRole, using: member }),
    pgPolicy(`${table}_insert`, { for: 'insert', to: authenticatedRole, withCheck: owner }),
    pgPolicy(`${table}_update`, { for: 'update', to: authenticatedRole, using: owner, withCheck: owner }),
    pgPolicy(`${table}_delete`, { for: 'delete', to: authenticatedRole, using: owner }),
  ]
}

/**
 * RLS for requests of connected sites: only rows of the account of the site key.
 * Table privileges for crm_site are granted separately, in SQL migrations.
 */
export function sitePolicies(table: string, accountId: AnyPgColumn, ops: ('select' | 'insert' | 'update')[]) {
  const own = sql`${accountId} = (select public.site_account_id())`
  return ops.map(op =>
    op === 'insert'
      ? pgPolicy(`${table}_site_insert`, { for: 'insert', to: siteRole, withCheck: own })
      : op === 'update'
        ? pgPolicy(`${table}_site_update`, { for: 'update', to: siteRole, using: own, withCheck: own })
        : pgPolicy(`${table}_site_select`, { for: 'select', to: siteRole, using: own }),
  )
}
