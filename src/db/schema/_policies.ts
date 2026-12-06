import { sql, type SQL } from "drizzle-orm";
import { pgPolicy, pgRole, type AnyPgColumn } from "drizzle-orm/pg-core";
import { authenticatedRole } from "drizzle-orm/supabase";
import type { Action, Area } from "@/features/members/permissions";

/** Role used by requests of connected sites (created in migration 0016_site_role). */
export const siteRole = pgRole("crm_site").existing();

/**
 * "This row belongs to one of my accounts". The subquery runs once per query;
 * a per-row function call (is_member(account_id)) made large lists slow.
 */
export const isMemberOf = (accountId: AnyPgColumn): SQL =>
  sql`${accountId} in (select public.member_account_ids())`;
export const isOwnerOf = (accountId: AnyPgColumn): SQL =>
  sql`${accountId} in (select public.owner_account_ids())`;
/** "One of my accounts, and it is not in read-only" (plan tappa 8): for the writes that every member may do. */
export const isWritableMemberOf = (accountId: AnyPgColumn): SQL =>
  sql`${accountId} in (select public.writable_member_account_ids())`;

/** Standard RLS for account data: members of the account can read and write its rows. */
export function memberPolicies(table: string, accountId: AnyPgColumn) {
  const member = isMemberOf(accountId);
  const write = isWritableMemberOf(accountId);
  return [
    pgPolicy(`${table}_select`, {
      for: "select",
      to: authenticatedRole,
      using: member,
    }),
    pgPolicy(`${table}_insert`, {
      for: "insert",
      to: authenticatedRole,
      withCheck: write,
    }),
    pgPolicy(`${table}_update`, {
      for: "update",
      to: authenticatedRole,
      using: write,
      withCheck: write,
    }),
    pgPolicy(`${table}_delete`, {
      for: "delete",
      to: authenticatedRole,
      using: write,
    }),
  ];
}

export type Grant = [Area, Action];

/**
 * "The current user may do one of these on this row's account" (design 2026-11-02 §4.3).
 * Area and action are fixed names from the code, written as SQL literals in the policy.
 */
export function permittedTo(accountId: AnyPgColumn, ...grants: Grant[]): SQL {
  const parts = grants.map(
    ([area, action]) =>
      sql`${accountId} in (select public.permitted_account_ids(${sql.raw(`'${area}'`)}, ${sql.raw(`'${action}'`)}))`,
  );
  return parts.length === 1 ? parts[0] : sql`(${sql.join(parts, sql` or `)})`;
}

/** Members (or the roles in `read`) read; only roles with one of the `write` grants insert, update and delete. */
export function permissionPolicies(
  table: string,
  accountId: AnyPgColumn,
  opts: { read?: Grant[]; write: Grant[] },
) {
  const read = opts.read
    ? permittedTo(accountId, ...opts.read)
    : isMemberOf(accountId);
  const write = permittedTo(accountId, ...opts.write);
  return [
    pgPolicy(`${table}_select`, {
      for: "select",
      to: authenticatedRole,
      using: read,
    }),
    pgPolicy(`${table}_insert`, {
      for: "insert",
      to: authenticatedRole,
      withCheck: write,
    }),
    pgPolicy(`${table}_update`, {
      for: "update",
      to: authenticatedRole,
      using: write,
      withCheck: write,
    }),
    pgPolicy(`${table}_delete`, {
      for: "delete",
      to: authenticatedRole,
      using: write,
    }),
  ];
}

/**
 * RLS for requests of connected sites: only rows of the account of the site key.
 * Table privileges for crm_site are granted separately, in SQL migrations.
 */
export function sitePolicies(
  table: string,
  accountId: AnyPgColumn,
  ops: ("select" | "insert" | "update")[],
) {
  const own = sql`${accountId} = (select public.site_account_id())`;
  return ops.map((op) =>
    op === "insert"
      ? pgPolicy(`${table}_site_insert`, {
          for: "insert",
          to: siteRole,
          withCheck: own,
        })
      : op === "update"
        ? pgPolicy(`${table}_site_update`, {
            for: "update",
            to: siteRole,
            using: own,
            withCheck: own,
          })
        : pgPolicy(`${table}_site_select`, {
            for: "select",
            to: siteRole,
            using: own,
          }),
  );
}

/** Role of the email worker and of public email links (created in the crm_mail migration of tappa 4). */
export const mailRole = pgRole("crm_mail").existing();

/** RLS for the email worker and links: only rows of the account set by withMailDb (app.mail_account). */
export function mailPolicies(
  table: string,
  accountId: AnyPgColumn,
  ops: ("select" | "insert" | "update" | "delete")[],
) {
  const own = sql`${accountId} = (select public.mail_account_id())`;
  return ops.map((op) =>
    op === "insert"
      ? pgPolicy(`${table}_mail_insert`, {
          for: "insert",
          to: mailRole,
          withCheck: own,
        })
      : op === "update"
        ? pgPolicy(`${table}_mail_update`, {
            for: "update",
            to: mailRole,
            using: own,
            withCheck: own,
          })
        : pgPolicy(`${table}_mail_${op}`, {
            for: op,
            to: mailRole,
            using: own,
          }),
  );
}
