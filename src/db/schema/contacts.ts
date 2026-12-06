import { sql, type SQL } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";
import { mailPolicies, memberPolicies, sitePolicies } from "./_policies";
import { accounts } from "./accounts";
import type { Stage } from "@/features/stages/stages";

export type Address = {
  street?: string;
  city?: string;
  zip?: string;
  province?: string;
  country?: string;
};
export type ContactSource =
  | "manual"
  | "import"
  | "site"
  | "form"
  | "event"
  | "ai";
export type CustomValues = Record<string, string | number | boolean | null>;

const searchable = (...parts: SQL[]) =>
  sql`lower(${sql.join(
    parts.map((p) => sql`coalesce(${p}, '')`),
    sql` || ' ' || `,
  )})`;

export const contacts = pgTable(
  "contacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    firstName: text("first_name"),
    lastName: text("last_name"),
    email: text("email"),
    phone: text("phone"),
    birthDate: date("birth_date"),
    address: jsonb("address")
      .$type<Address>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    notes: text("notes"),
    source: text("source").$type<ContactSource>().notNull().default("manual"),
    /** Fase del lead (tappa 10, Task 3): see features/stages/stages.ts. */
    stage: text("stage").$type<Stage>().notNull().default("lead"),
    stageChangedAt: timestamp("stage_changed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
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
    searchText: text("search_text").generatedAlwaysAs(
      (): SQL =>
        searchable(sql`first_name`, sql`last_name`, sql`email`, sql`phone`),
    ),
  },
  (t) => [
    check(
      "contacts_source_check",
      sql`${t.source} in ('manual','import','site','form','event','ai')`,
    ),
    check(
      "contacts_stage_check",
      sql`${t.stage} in ('subscriber','lead','mql','sql','opportunity','customer','loyal','other')`,
    ),
    index("contacts_account_stage_idx").on(t.accountId, t.stage),
    index("contacts_account_email_idx").on(t.accountId, t.email),
    index("contacts_account_phone_idx").on(t.accountId, t.phone),
    index("contacts_account_deleted_idx").on(t.accountId, t.deletedAt),
    // Filters on the city compare lower(address->>'city'); this index keeps them fast with 25.000 contacts.
    index("contacts_account_city_idx").on(
      t.accountId,
      sql`lower((${t.address} ->> 'city'))`,
    ),
    index("contacts_search_trgm_idx").using(
      "gin",
      sql`${t.searchText} gin_trgm_ops`,
    ),
    ...memberPolicies("contacts", t.accountId),
    ...sitePolicies("contacts", t.accountId, ["select", "insert", "update"]),
    ...mailPolicies("contacts", t.accountId, ["select"]),
  ],
).enableRLS();

export const companies = pgTable(
  "companies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    vatNumber: text("vat_number"),
    /** Country of the partita IVA (tappa 10, Task 2): ISO code, EL for Greece, XX for others. */
    vatCountry: text("vat_country").notNull().default("IT"),
    taxCode: text("tax_code"),
    address: jsonb("address")
      .$type<Address>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    website: text("website"),
    phone: text("phone"),
    email: text("email"),
    industry: text("industry"),
    /** "Fatturato annuo" (design 2026-11-02 §7.1), in cents; reports divide companies by bands of it. */
    annualRevenueCents: bigint("annual_revenue_cents", { mode: "number" }),
    stage: text("stage").$type<Stage>().notNull().default("lead"),
    stageChangedAt: timestamp("stage_changed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** Listino of the company (tappa 10, Task 4; Pro): its prices in the quotes. FK in migration 0086 (price_lists is in sales.ts). */
    priceListId: uuid("price_list_id"),
    notes: text("notes"),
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
    searchText: text("search_text").generatedAlwaysAs(
      (): SQL => searchable(sql`name`, sql`vat_number`, sql`email`, sql`phone`),
    ),
  },
  (t) => [
    index("companies_account_deleted_idx").on(t.accountId, t.deletedAt),
    index("companies_account_city_idx").on(
      t.accountId,
      sql`lower((${t.address} ->> 'city'))`,
    ),
    index("companies_account_vat_idx").on(t.accountId, t.vatNumber),
    check(
      "companies_stage_check",
      sql`${t.stage} in ('subscriber','lead','mql','sql','opportunity','customer','loyal','other')`,
    ),
    index("companies_account_stage_idx").on(t.accountId, t.stage),
    check(
      "companies_annual_revenue_check",
      sql`${t.annualRevenueCents} is null or ${t.annualRevenueCents} >= 0`,
    ),
    index("companies_search_trgm_idx").using(
      "gin",
      sql`${t.searchText} gin_trgm_ops`,
    ),
    ...memberPolicies("companies", t.accountId),
    ...mailPolicies("companies", t.accountId, ["select"]),
  ],
).enableRLS();

export const contactCompanies = pgTable(
  "contact_companies",
  {
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    role: text("role"),
    isPrimary: boolean("is_primary").notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.contactId, t.companyId] }),
    uniqueIndex("contact_companies_one_primary_idx")
      .on(t.contactId)
      .where(sql`${t.isPrimary}`),
    index("contact_companies_company_idx").on(t.companyId),
    ...memberPolicies("contact_companies", t.accountId),
    ...mailPolicies("contact_companies", t.accountId, ["select"]),
  ],
).enableRLS();
