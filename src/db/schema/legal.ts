import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { authenticatedRole, authUsers } from "drizzle-orm/supabase";
import { accounts } from "./accounts";
import { isOwnerOf } from "./_policies";

export type LegalDocKey = "terms" | "dpa";

/**
 * Who accepted which version of the terms and of the data processing agreement, for an account (plan tappa 8, Task 2).
 * Written by the owner for themselves, also when the account is read-only; never changed afterwards.
 */
export const legalAcceptances = pgTable(
  "legal_acceptances",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    document: text("document").$type<LegalDocKey>().notNull(),
    version: text("version").notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "legal_acceptances_document_check",
      sql`${t.document} in ('terms','dpa')`,
    ),
    index("legal_acceptances_account_idx").on(
      t.accountId,
      t.document,
      t.version,
    ),
    pgPolicy("legal_acceptances_select", {
      for: "select",
      to: authenticatedRole,
      using: isOwnerOf(t.accountId),
    }),
    pgPolicy("legal_acceptances_insert", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`${isOwnerOf(t.accountId)} and ${t.userId} = (select auth.uid())`,
    }),
  ],
).enableRLS();
