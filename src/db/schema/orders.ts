import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";
import { mailPolicies, permissionPolicies, sitePolicies } from "./_policies";
import { accounts } from "./accounts";
import { companies, contacts } from "./contacts";
import { siteKeys } from "./sites";
import { catalogItems } from "./sales";

export type OrderChannel = "banco" | "sito" | "telefono" | "altro";
export type OrderStatus = "pending" | "completed" | "cancelled";

/** A purchase. Amounts in cents. paid_cents excludes free reward lines and is what earns points. */
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id").references(() => contacts.id, {
      onDelete: "set null",
    }),
    companyId: uuid("company_id").references(() => companies.id, {
      onDelete: "set null",
    }),
    externalId: text("external_id"),
    siteKeyId: uuid("site_key_id").references(() => siteKeys.id, {
      onDelete: "set null",
    }),
    channel: text("channel").$type<OrderChannel>().notNull(),
    status: text("status").$type<OrderStatus>().notNull(),
    totalCents: integer("total_cents").notNull(),
    paidCents: integer("paid_cents").notNull(),
    pointsExpected: integer("points_expected").notNull().default(0),
    /** Part of points_expected that is the welcome bonus: credited only if the person has not had it yet. */
    pointsWelcome: integer("points_welcome").notNull().default(0),
    orderedAt: timestamp("ordered_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    notes: text("notes"),
    createdBy: uuid("created_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "orders_channel_check",
      sql`${t.channel} in ('banco','sito','telefono','altro')`,
    ),
    check(
      "orders_status_check",
      sql`${t.status} in ('pending','completed','cancelled')`,
    ),
    check(
      "orders_amounts_check",
      sql`${t.totalCents} >= 0 and ${t.paidCents} >= 0 and ${t.paidCents} <= ${t.totalCents}`,
    ),
    uniqueIndex("orders_external_idx")
      .on(t.accountId, t.externalId)
      .where(sql`${t.externalId} is not null`),
    index("orders_contact_idx").on(
      t.accountId,
      t.contactId,
      t.status,
      t.orderedAt,
    ),
    index("orders_ordered_idx").on(t.accountId, t.orderedAt),
    ...permissionPolicies("orders", t.accountId, {
      read: [
        ["orders", "view"],
        ["loyalty_desk", "view"],
      ],
      write: [
        ["orders", "edit"],
        ["loyalty_desk", "edit"],
      ],
    }),
    ...sitePolicies("orders", t.accountId, ["select", "insert", "update"]),
    ...mailPolicies("orders", t.accountId, ["select"]),
  ],
).enableRLS();

export const orderLines = pgTable(
  "order_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** The product of the line (tappa 10, Task 4), when chosen from Prodotti; free lines have none. */
    productId: uuid("product_id").references(() => catalogItems.id, {
      onDelete: "set null",
    }),
    quantity: integer("quantity").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
    isReward: boolean("is_reward").notNull().default(false),
    position: integer("position").notNull().default(0),
  },
  (t) => [
    check("order_lines_quantity_check", sql`${t.quantity} > 0`),
    check("order_lines_price_check", sql`${t.unitPriceCents} >= 0`),
    index("order_lines_order_idx").on(t.orderId),
    index("order_lines_product_idx")
      .on(t.accountId, t.productId)
      .where(sql`${t.productId} is not null`),
    ...permissionPolicies("order_lines", t.accountId, {
      read: [
        ["orders", "view"],
        ["loyalty_desk", "view"],
      ],
      write: [
        ["orders", "edit"],
        ["loyalty_desk", "edit"],
      ],
    }),
    ...sitePolicies("order_lines", t.accountId, ["select", "insert"]),
  ],
).enableRLS();
