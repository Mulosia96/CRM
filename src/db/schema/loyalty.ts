import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authenticatedRole, authUsers } from "drizzle-orm/supabase";
import {
  mailPolicies,
  permissionPolicies,
  permittedTo,
  sitePolicies,
} from "./_policies";
import { accounts } from "./accounts";
import { contacts } from "./contacts";
import { orders } from "./orders";

/** Rules of the loyalty programme of an account (LoyaltyProgram in features/loyalty/rules.ts). No row = defaults. */
export const loyaltyPrograms = pgTable(
  "loyalty_programs",
  {
    accountId: uuid("account_id")
      .primaryKey()
      .references(() => accounts.id, { onDelete: "cascade" }),
    settings: jsonb("settings").$type<unknown>().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    ...permissionPolicies("loyalty_programs", t.accountId, {
      read: [
        ["loyalty_desk", "view"],
        ["loyalty_rules", "view"],
        ["orders", "view"],
      ],
      write: [["loyalty_rules", "edit"]],
    }),
    ...sitePolicies("loyalty_programs", t.accountId, ["select"]),
    ...mailPolicies("loyalty_programs", t.accountId, ["select"]),
  ],
).enableRLS();

export const loyaltyRewards = pgTable(
  "loyalty_rewards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    cost: integer("cost").notNull(),
    active: boolean("active").notNull().default(true),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("loyalty_rewards_cost_check", sql`${t.cost} > 0`),
    index("loyalty_rewards_account_idx").on(t.accountId, t.position),
    ...permissionPolicies("loyalty_rewards", t.accountId, {
      read: [
        ["loyalty_desk", "view"],
        ["loyalty_rules", "view"],
        ["orders", "view"],
      ],
      write: [["loyalty_rules", "edit"]],
    }),
    ...sitePolicies("loyalty_rewards", t.accountId, ["select"]),
    ...mailPolicies("loyalty_rewards", t.accountId, ["select"]),
  ],
).enableRLS();

export type EnrolledVia = "cassa" | "sito" | "manuale" | "import";

/** A person enrolled in the points programme, with the birthday (day and month only) for the gift. */
export const loyaltyCards = pgTable(
  "loyalty_cards",
  {
    contactId: uuid("contact_id")
      .primaryKey()
      .references(() => contacts.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    enrolledAt: timestamp("enrolled_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    enrolledVia: text("enrolled_via").$type<EnrolledVia>().notNull(),
    birthdayDay: integer("birthday_day"),
    birthdayMonth: integer("birthday_month"),
    birthdaySetAt: timestamp("birthday_set_at", { withTimezone: true }),
    birthdayUsedYear: integer("birthday_used_year"),
  },
  (t) => [
    check(
      "loyalty_cards_via_check",
      sql`${t.enrolledVia} in ('cassa','sito','manuale','import')`,
    ),
    index("loyalty_cards_account_idx").on(t.accountId),
    ...permissionPolicies("loyalty_cards", t.accountId, {
      read: [
        ["orders", "view"],
        ["loyalty_desk", "view"],
      ],
      write: [
        ["orders", "edit"],
        ["loyalty_desk", "edit"],
      ],
    }),
    ...sitePolicies("loyalty_cards", t.accountId, [
      "select",
      "insert",
      "update",
    ]),
    ...mailPolicies("loyalty_cards", t.accountId, ["select"]),
  ],
).enableRLS();

export type LedgerKind =
  | "earn"
  | "welcome"
  | "redeem"
  | "refund"
  | "adjust"
  | "birthday";

/**
 * Every points movement. Append-only (see migration): the balance is sum(delta).
 * One earn / welcome / refund per order at most (unique index), so retries never double them.
 */
export const loyaltyLedger = pgTable(
  "loyalty_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    delta: integer("delta").notNull(),
    kind: text("kind").$type<LedgerKind>().notNull(),
    orderId: uuid("order_id").references(() => orders.id, {
      onDelete: "set null",
    }),
    rewardId: uuid("reward_id").references(() => loyaltyRewards.id, {
      onDelete: "set null",
    }),
    note: text("note"),
    createdBy: uuid("created_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "loyalty_ledger_kind_check",
      sql`${t.kind} in ('earn','welcome','redeem','refund','adjust','birthday')`,
    ),
    uniqueIndex("loyalty_ledger_once_per_order_idx")
      .on(t.orderId, t.kind)
      .where(sql`${t.kind} in ('earn','welcome','refund')`),
    index("loyalty_ledger_contact_idx").on(
      t.accountId,
      t.contactId,
      t.createdAt.desc(),
    ),
    pgPolicy("loyalty_ledger_select", {
      for: "select",
      to: authenticatedRole,
      using: permittedTo(
        t.accountId,
        ["orders", "view"],
        ["loyalty_desk", "view"],
      ),
    }),
    pgPolicy("loyalty_ledger_insert", {
      for: "insert",
      to: authenticatedRole,
      withCheck: permittedTo(
        t.accountId,
        ["orders", "edit"],
        ["loyalty_desk", "edit"],
      ),
    }),
    pgPolicy("loyalty_ledger_update", {
      for: "update",
      to: authenticatedRole,
      using: permittedTo(
        t.accountId,
        ["orders", "edit"],
        ["loyalty_desk", "edit"],
      ),
      withCheck: permittedTo(
        t.accountId,
        ["orders", "edit"],
        ["loyalty_desk", "edit"],
      ),
    }),
    ...sitePolicies("loyalty_ledger", t.accountId, ["select", "insert"]),
    ...mailPolicies("loyalty_ledger", t.accountId, ["select"]),
  ],
).enableRLS();
