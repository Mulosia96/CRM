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
import {
  isMemberOf,
  isOwnerOf,
  isWritableMemberOf,
  mailPolicies,
  sitePolicies,
} from "./_policies";
import { accounts } from "./accounts";
import { contacts } from "./contacts";

export type ConsentPurpose = "email_marketing" | "loyalty_profiling";
export type ConsentStatus = "granted" | "revoked";

/**
 * Consent history, append-only: the current state is the latest row per person and purpose.
 * Members can read and add rows; only contact_id can be changed (merging contacts), see migration.
 */
export const consents = pgTable(
  "consents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    purpose: text("purpose").$type<ConsentPurpose>().notNull(),
    status: text("status").$type<ConsentStatus>().notNull(),
    source: text("source").notNull(),
    noticeText: text("notice_text").notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    recordedBy: uuid("recorded_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
  },
  (t) => [
    check(
      "consents_purpose_check",
      sql`${t.purpose} in ('email_marketing','loyalty_profiling')`,
    ),
    check("consents_status_check", sql`${t.status} in ('granted','revoked')`),
    index("consents_contact_idx").on(
      t.accountId,
      t.contactId,
      t.purpose,
      t.recordedAt.desc(),
    ),
    pgPolicy("consents_select", {
      for: "select",
      to: authenticatedRole,
      using: isMemberOf(t.accountId),
    }),
    pgPolicy("consents_insert", {
      for: "insert",
      to: authenticatedRole,
      withCheck: isWritableMemberOf(t.accountId),
    }),
    pgPolicy("consents_update", {
      for: "update",
      to: authenticatedRole,
      using: isWritableMemberOf(t.accountId),
      withCheck: isWritableMemberOf(t.accountId),
    }),
    ...sitePolicies("consents", t.accountId, ["select", "insert"]),
    ...mailPolicies("consents", t.accountId, ["select", "insert"]),
  ],
).enableRLS();

/** Proof that a person was erased, without any personal data (reference = SHA-256 of the old id). */
export const erasureLog = pgTable(
  "erasure_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    erasedAt: timestamp("erased_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    erasedBy: uuid("erased_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    reference: text("reference").notNull(),
  },
  (t) => [
    pgPolicy("erasure_log_select", {
      for: "select",
      to: authenticatedRole,
      using: isOwnerOf(t.accountId),
    }),
    pgPolicy("erasure_log_insert", {
      for: "insert",
      to: authenticatedRole,
      withCheck: isOwnerOf(t.accountId),
    }),
  ],
).enableRLS();
