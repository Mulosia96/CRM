import { sql } from "drizzle-orm";
import {
  check,
  index,
  jsonb,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { authenticatedRole, authUsers } from "drizzle-orm/supabase";
import { isMemberOf, isOwnerOf } from "./_policies";
import { accounts } from "./accounts";

/** Who runs the platform (Simone): the panel and the support access (plan tappa 8, Tasks 8 and 9). Added by hand. */
export const platformAdmins = pgTable(
  "platform_admins",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    pgPolicy("platform_admins_select", {
      for: "select",
      to: authenticatedRole,
      using: sql`${t.userId} = (select auth.uid())`,
    }),
  ],
).enableRLS();

/**
 * The owner lets the support in for a while (plan tappa 8, Task 8): until `expiresAt`, unless revoked before.
 * While it lasts the platform admins work in the account with the "Assistenza" role (no export, no delete).
 */
export const supportGrants = pgTable(
  "support_grants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    grantedBy: uuid("granted_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("support_grants_account_idx").on(t.accountId, t.expiresAt),
    pgPolicy("support_grants_select", {
      for: "select",
      to: authenticatedRole,
      using: isMemberOf(t.accountId),
    }),
    pgPolicy("support_grants_insert", {
      for: "insert",
      to: authenticatedRole,
      withCheck: isOwnerOf(t.accountId),
    }),
    pgPolicy("support_grants_update", {
      for: "update",
      to: authenticatedRole,
      using: isOwnerOf(t.accountId),
      withCheck: isOwnerOf(t.accountId),
    }),
  ],
).enableRLS();

export type TicketSeverity = "blocking" | "problem" | "question";
export type TicketStatus = "open" | "answered" | "closed";

/** "Scrivi all'assistenza" (plan tappa 8, Task 10): who wrote sees their own; Simone answers from the panel. */
export const supportTickets = pgTable(
  "support_tickets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    severity: text("severity").$type<TicketSeverity>().notNull(),
    message: text("message").notNull(),
    /** The page the person wrote from. */
    page: text("page"),
    /** Browser and last error, only with the person's consent. */
    tech: jsonb("tech").$type<Record<string, string>>(),
    status: text("status").$type<TicketStatus>().notNull().default("open"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "support_tickets_severity_check",
      sql`${t.severity} in ('blocking','problem','question')`,
    ),
    check(
      "support_tickets_status_check",
      sql`${t.status} in ('open','answered','closed')`,
    ),
    index("support_tickets_user_idx").on(t.userId, t.createdAt),
    index("support_tickets_status_idx").on(t.status, t.createdAt),
    pgPolicy("support_tickets_select", {
      for: "select",
      to: authenticatedRole,
      using: sql`${t.userId} = (select auth.uid())`,
    }),
    pgPolicy("support_tickets_insert", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`${t.userId} = (select auth.uid()) and ${isMemberOf(t.accountId)} and ${t.status} = 'open'`,
    }),
  ],
).enableRLS();

export const supportTicketReplies = pgTable(
  "support_ticket_replies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => supportTickets.id, { onDelete: "cascade" }),
    /** support: Simone; user: who wrote the ticket. */
    author: text("author").$type<"support" | "user">().notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "support_ticket_replies_author_check",
      sql`${t.author} in ('support','user')`,
    ),
    index("support_ticket_replies_ticket_idx").on(t.ticketId, t.createdAt),
    pgPolicy("support_ticket_replies_select", {
      for: "select",
      to: authenticatedRole,
      using: sql`exists (select 1 from public.support_tickets s where s.id = ${t.ticketId} and s.user_id = (select auth.uid()))`,
    }),
  ],
).enableRLS();
