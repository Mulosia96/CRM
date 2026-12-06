import { sql, type SQL } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { authenticatedRole, authUsers } from "drizzle-orm/supabase";
import {
  isMemberOf,
  isOwnerOf,
  isWritableMemberOf,
  mailPolicies,
  permissionPolicies,
  permittedTo,
  type Grant,
} from "./_policies";
import { accounts } from "./accounts";
import { companies, contacts, type CustomValues } from "./contacts";

// Sales (tappa 7, design §5.11): pipelines with stages, deals on a board, a catalogue, quotes with a PDF, reminders.
// Money in cents, VAT excluded. Area of permissions: 'sales'.

export type StageKind = "open" | "won" | "lost";
export type VatRate = 22 | 10 | 5 | 4 | 0;
export type QuoteStatus =
  | "draft"
  | "sent"
  | "accepted"
  | "rejected"
  | "expired"
  | "cancelled"
  | "replaced";

const salesRead = {
  read: [["sales", "view"]] as ["sales", "view"][],
  write: [["sales", "edit"]] as ["sales", "edit"][],
};
/** Products are read by who sees them, makes quotes or writes orders; written by who edits them (tappa 10). */
const productsAccess = {
  read: [
    ["products", "view"],
    ["sales", "view"],
    ["orders", "edit"],
    ["loyalty_desk", "edit"],
  ] as Grant[],
  write: [["products", "edit"]] as Grant[],
};

export const salesPipelines = pgTable(
  "sales_pipelines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    position: integer("position").notNull().default(0),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "sales_pipelines_name_check",
      sql`length(trim(${t.name})) between 1 and 80`,
    ),
    index("sales_pipelines_account_idx").on(t.accountId, t.position),
    // Pipelines and stages are lists of the business: everyone with sales.view reads them, settings.edit changes them.
    ...permissionPolicies("sales_pipelines", t.accountId, {
      read: [["sales", "view"]],
      write: [["settings", "edit"]],
    }),
    ...mailPolicies("sales_pipelines", t.accountId, ["select"]),
  ],
).enableRLS();

export const salesStages = pgTable(
  "sales_stages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    pipelineId: uuid("pipeline_id")
      .notNull()
      .references(() => salesPipelines.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    position: integer("position").notNull().default(0),
    kind: text("kind").$type<StageKind>().notNull().default("open"),
    /** Chance of winning, for the "weighted value" of the reports. */
    probability: integer("probability"),
  },
  (t) => [
    check("sales_stages_kind_check", sql`${t.kind} in ('open','won','lost')`),
    check(
      "sales_stages_name_check",
      sql`length(trim(${t.name})) between 1 and 60`,
    ),
    check(
      "sales_stages_probability_check",
      sql`${t.probability} is null or ${t.probability} between 0 and 100`,
    ),
    index("sales_stages_pipeline_idx").on(t.pipelineId, t.position),
    ...permissionPolicies("sales_stages", t.accountId, {
      read: [["sales", "view"]],
      write: [["settings", "edit"]],
    }),
    ...mailPolicies("sales_stages", t.accountId, ["select"]),
  ],
).enableRLS();

export const deals = pgTable(
  "deals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    pipelineId: uuid("pipeline_id")
      .notNull()
      .references(() => salesPipelines.id),
    stageId: uuid("stage_id")
      .notNull()
      .references(() => salesStages.id),
    title: text("title").notNull(),
    valueCents: integer("value_cents").notNull().default(0),
    expectedCloseOn: date("expected_close_on"),
    ownerUserId: uuid("owner_user_id").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    contactId: uuid("contact_id").references(() => contacts.id, {
      onDelete: "set null",
    }),
    companyId: uuid("company_id").references(() => companies.id, {
      onDelete: "set null",
    }),
    lostReason: text("lost_reason"),
    /** Last change of stage: "stuck for N days" counts from here. */
    stageChangedAt: timestamp("stage_changed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    wonAt: timestamp("won_at", { withTimezone: true }),
    lostAt: timestamp("lost_at", { withTimezone: true }),
    custom: jsonb("custom")
      .$type<CustomValues>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdBy: uuid("created_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    check("deals_title_check", sql`length(trim(${t.title})) between 1 and 160`),
    check("deals_value_check", sql`${t.valueCents} >= 0`),
    index("deals_board_idx")
      .on(t.accountId, t.pipelineId, t.stageId)
      .where(sql`${t.deletedAt} is null`),
    index("deals_contact_idx").on(t.accountId, t.contactId),
    index("deals_company_idx").on(t.accountId, t.companyId),
    ...permissionPolicies("deals", t.accountId, salesRead),
    ...mailPolicies("deals", t.accountId, ["select", "insert"]),
  ],
).enableRLS();

export const catalogItems = pgTable(
  "catalog_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    unitPriceCents: integer("unit_price_cents").notNull(),
    vatRate: integer("vat_rate").$type<VatRate>().notNull().default(22),
    /** For VAT 0: the wording of the exemption shown on the quote ("Esente art. 10 DPR 633/72"). */
    vatNote: text("vat_note"),
    unit: text("unit"),
    /** Prodotti (tappa 10, Task 4): code, category and photo for every plan; the purchase cost only with productPricing. */
    code: text("code"),
    category: text("category"),
    imagePath: text("image_path"),
    costCents: integer("cost_cents"),
    /** Not active: kept for the old quotes and orders, not offered any more. */
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "catalog_items_name_check",
      sql`length(trim(${t.name})) between 1 and 160`,
    ),
    check("catalog_items_price_check", sql`${t.unitPriceCents} >= 0`),
    check(
      "catalog_items_cost_check",
      sql`${t.costCents} is null or ${t.costCents} >= 0`,
    ),
    check("catalog_items_vat_check", sql`${t.vatRate} in (22,10,5,4,0)`),
    index("catalog_items_account_idx").on(t.accountId, t.name),
    uniqueIndex("catalog_items_code_idx")
      .on(t.accountId, sql`lower(${t.code})`)
      .where(sql`${t.code} is not null`),
    index("catalog_items_category_idx").on(t.accountId, t.category),
    ...permissionPolicies("catalog_items", t.accountId, productsAccess),
  ],
).enableRLS();

/** Listini (tappa 10, Task 4; Pro): another price of the same product, for example for companies. */
export const priceLists = pgTable(
  "price_lists",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "price_lists_name_check",
      sql`length(trim(${t.name})) between 1 and 80`,
    ),
    uniqueIndex("price_lists_name_idx").on(t.accountId, sql`lower(${t.name})`),
    ...permissionPolicies("price_lists", t.accountId, productsAccess),
  ],
).enableRLS();

export const productPrices = pgTable(
  "product_prices",
  {
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => catalogItems.id, { onDelete: "cascade" }),
    priceListId: uuid("price_list_id")
      .notNull()
      .references(() => priceLists.id, { onDelete: "cascade" }),
    unitPriceCents: integer("unit_price_cents").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.itemId, t.priceListId] }),
    check("product_prices_price_check", sql`${t.unitPriceCents} >= 0`),
    index("product_prices_list_idx").on(t.priceListId),
    ...permissionPolicies("product_prices", t.accountId, productsAccess),
  ],
).enableRLS();

export const quotes = pgTable(
  "quotes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    dealId: uuid("deal_id").references(() => deals.id, {
      onDelete: "set null",
    }),
    contactId: uuid("contact_id").references(() => contacts.id, {
      onDelete: "set null",
    }),
    companyId: uuid("company_id").references(() => companies.id, {
      onDelete: "set null",
    }),
    /** Given at the first send (or final PDF), per account and year, without gaps. Null while a draft. */
    number: integer("number"),
    year: integer("year"),
    version: integer("version").notNull().default(1),
    /** The quote this one corrects (same number, version + 1). */
    previousId: uuid("previous_id").references((): AnyPgColumn => quotes.id, {
      onDelete: "set null",
    }),
    status: text("status").$type<QuoteStatus>().notNull().default("draft"),
    title: text("title"),
    validUntil: date("valid_until"),
    notes: text("notes"),
    terms: text("terms"),
    discountPercent: numeric("discount_percent", { precision: 5, scale: 2 })
      .notNull()
      .default("0"),
    /** Kept up to date at every save, for lists and reports (VAT excluded / included). */
    taxableCents: integer("taxable_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull().default(0),
    /** Frozen when the number is given: lines, totals, business and customer data, logo. The PDF is rebuilt from it. */
    snapshot: jsonb("snapshot").$type<Record<string, unknown>>(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    check(
      "quotes_status_check",
      sql`${t.status} in ('draft','sent','accepted','rejected','expired','cancelled','replaced')`,
    ),
    check("quotes_discount_check", sql`${t.discountPercent} between 0 and 100`),
    check(
      "quotes_number_check",
      sql`(${t.number} is null) = (${t.year} is null)`,
    ),
    uniqueIndex("quotes_number_version_uq")
      .on(t.accountId, t.year, t.number, t.version)
      .where(sql`${t.number} is not null`),
    index("quotes_deal_idx").on(t.accountId, t.dealId),
    index("quotes_contact_idx").on(t.accountId, t.contactId),
    index("quotes_status_idx").on(t.accountId, t.status, t.sentAt),
    ...permissionPolicies("quotes", t.accountId, salesRead),
    ...mailPolicies("quotes", t.accountId, ["select", "update"]),
  ],
).enableRLS();

export const quoteLines = pgTable(
  "quote_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    quoteId: uuid("quote_id")
      .notNull()
      .references(() => quotes.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    catalogItemId: uuid("catalog_item_id").references(() => catalogItems.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    description: text("description"),
    quantity: numeric("quantity", { precision: 12, scale: 3 })
      .notNull()
      .default("1"),
    unit: text("unit"),
    unitPriceCents: integer("unit_price_cents").notNull(),
    discountPercent: numeric("discount_percent", { precision: 5, scale: 2 })
      .notNull()
      .default("0"),
    vatRate: integer("vat_rate").$type<VatRate>().notNull().default(22),
    vatNote: text("vat_note"),
  },
  (t) => [
    check("quote_lines_quantity_check", sql`${t.quantity} > 0`),
    check("quote_lines_price_check", sql`${t.unitPriceCents} >= 0`),
    check(
      "quote_lines_discount_check",
      sql`${t.discountPercent} between 0 and 100`,
    ),
    check("quote_lines_vat_check", sql`${t.vatRate} in (22,10,5,4,0)`),
    index("quote_lines_quote_idx").on(t.quoteId, t.position),
    ...permissionPolicies("quote_lines", t.accountId, salesRead),
    ...mailPolicies("quote_lines", t.accountId, ["select"]),
  ],
).enableRLS();

/** Last number given per account and year; locked with "for update" when a quote gets its number. */
export const quoteCounters = pgTable(
  "quote_counters",
  {
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    year: integer("year").notNull(),
    lastNumber: integer("last_number").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.accountId, t.year] }),
    pgPolicy("quote_counters_select", {
      for: "select",
      to: authenticatedRole,
      using: permittedTo(t.accountId, ["sales", "view"]),
    }),
    pgPolicy("quote_counters_insert", {
      for: "insert",
      to: authenticatedRole,
      withCheck: permittedTo(t.accountId, ["sales", "edit"]),
    }),
    pgPolicy("quote_counters_update", {
      for: "update",
      to: authenticatedRole,
      using: permittedTo(t.accountId, ["sales", "edit"]),
      withCheck: permittedTo(t.accountId, ["sales", "edit"]),
    }),
  ],
).enableRLS();

/**
 * "I may see this reminder" (plan tappa 7, Global Constraints): the owner of the account, who made it, who it is
 * assigned to, or who can see what it is linked to (contacts.view for a person or a company, sales.view for a deal).
 */
function reminderVisible(t: {
  accountId: AnyPgColumn;
  createdBy: AnyPgColumn;
  assignedUserId: AnyPgColumn;
  contactId: AnyPgColumn;
  companyId: AnyPgColumn;
  dealId: AnyPgColumn;
}): SQL {
  return sql`(${isMemberOf(t.accountId)} and (${isOwnerOf(t.accountId)} or ${t.createdBy} = (select auth.uid()) or ${t.assignedUserId} = (select auth.uid())
    or ((${t.contactId} is not null or ${t.companyId} is not null) and ${permittedTo(t.accountId, ["contacts", "view"])})
    or (${t.dealId} is not null and ${permittedTo(t.accountId, ["sales", "view"])})))`;
}

/** "I may link a reminder to these": a person or a company with contacts.view, a deal with sales.view. */
function reminderLinksAllowed(t: {
  accountId: AnyPgColumn;
  contactId: AnyPgColumn;
  companyId: AnyPgColumn;
  dealId: AnyPgColumn;
}): SQL {
  return sql`((${t.contactId} is null and ${t.companyId} is null) or ${permittedTo(t.accountId, ["contacts", "view"])})
    and (${t.dealId} is null or ${permittedTo(t.accountId, ["sales", "view"])})`;
}

export const reminders = pgTable(
  "reminders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    /** The day, Rome time. */
    dueOn: date("due_on").notNull(),
    /** Optional hour of the day, "HH:MM" Rome time. */
    dueTime: text("due_time"),
    assignedUserId: uuid("assigned_user_id").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    contactId: uuid("contact_id").references(() => contacts.id, {
      onDelete: "cascade",
    }),
    companyId: uuid("company_id").references(() => companies.id, {
      onDelete: "cascade",
    }),
    dealId: uuid("deal_id").references(() => deals.id, { onDelete: "cascade" }),
    /** Made by an automation step instead of a person. */
    automationId: uuid("automation_id"),
    doneAt: timestamp("done_at", { withTimezone: true }),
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
      "reminders_title_check",
      sql`length(trim(${t.title})) between 1 and 200`,
    ),
    check(
      "reminders_time_check",
      sql`${t.dueTime} is null or ${t.dueTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`,
    ),
    index("reminders_due_idx")
      .on(t.accountId, t.dueOn)
      .where(sql`${t.doneAt} is null`),
    index("reminders_assigned_idx").on(t.accountId, t.assignedUserId, t.dueOn),
    index("reminders_links_idx").on(
      t.accountId,
      t.contactId,
      t.companyId,
      t.dealId,
    ),
    pgPolicy("reminders_select", {
      for: "select",
      to: authenticatedRole,
      using: reminderVisible(t),
    }),
    pgPolicy("reminders_insert", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`${t.createdBy} = (select auth.uid()) and ${isWritableMemberOf(t.accountId)} and ${reminderLinksAllowed(t)}`,
    }),
    pgPolicy("reminders_update", {
      for: "update",
      to: authenticatedRole,
      using: sql`${reminderVisible(t)} and ${isWritableMemberOf(t.accountId)}`,
      withCheck: sql`${reminderVisible(t)} and ${reminderLinksAllowed(t)}`,
    }),
    pgPolicy("reminders_delete", {
      for: "delete",
      to: authenticatedRole,
      using: sql`${isWritableMemberOf(t.accountId)} and (${isOwnerOf(t.accountId)} or ${t.createdBy} = (select auth.uid()))`,
    }),
    ...mailPolicies("reminders", t.accountId, ["select", "insert"]),
  ],
).enableRLS();
