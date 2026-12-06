import { sql } from "drizzle-orm";
import type { StageRules } from "@/features/stages/stages";
import {
  check,
  index,
  jsonb,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authenticatedRole, authUsers } from "drizzle-orm/supabase";
import type { PermissionSet, PresetKey } from "@/features/members/permissions";
import { isMemberOf, isOwnerOf, mailPolicies, permittedTo } from "./_policies";

export type Modules = {
  loyalty: boolean;
  orders: boolean;
  sales: boolean;
  campaigns: boolean;
  events: boolean;
};

/** What the business writes on its documents. All optional; the PDF shows what is there. */
export type BusinessData = {
  legalName?: string;
  vatNumber?: string;
  taxCode?: string;
  street?: string;
  zip?: string;
  city?: string;
  province?: string;
  phone?: string;
  email?: string;
  iban?: string;
  /** Default conditions printed on every quote. */
  quoteTerms?: string;
  /** Days a quote stays valid (default 30). */
  quoteValidityDays?: number;
};

/** The assistant of the account (plan tappa 9, Task 4): on unless the owner switches it off, and the tone of the business. */
export type AiSettings = { enabled?: boolean; tone?: string };

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    businessType: text("business_type"),
    sellsTo: text("sells_to").$type<"people" | "companies" | "both">(),
    modules: jsonb("modules")
      .$type<Modules>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    /** Data of the business for documents (quotes, tappa 7). */
    business: jsonb("business")
      .$type<BusinessData>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    ai: jsonb("ai")
      .$type<AiSettings>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    /** Automatic moves of the lead stages that the business switched off (tappa 10, Task 3): missing = on. */
    stageRules: jsonb("stage_rules")
      .$type<StageRules>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    /** The name of the business in the links of its landing pages (tappa 13): …/p/<public_slug>/<page>. */
    publicSlug: text("public_slug"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("accounts_public_slug_idx").on(t.publicSlug),
    check(
      "accounts_sells_to_check",
      sql`${t.sellsTo} in ('people','companies','both')`,
    ),
    pgPolicy("accounts_select", {
      for: "select",
      to: authenticatedRole,
      using: isMemberOf(t.id),
    }),
    ...mailPolicies("accounts", t.id, ["select"]),
    pgPolicy("accounts_update", {
      for: "update",
      to: authenticatedRole,
      using: permittedTo(t.id, ["settings", "edit"]),
      withCheck: permittedTo(t.id, ["settings", "edit"]),
    }),
  ],
).enableRLS();

/**
 * Roles of an account (design 2026-11-02 §4): the six ready-made ones (preset) are created with
 * the account by a trigger; owners can add their own. Members read them, only owners write them.
 */
export const roles = pgTable(
  "roles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    preset: text("preset").$type<PresetKey>(),
    permissions: jsonb("permissions")
      .$type<PermissionSet>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("roles_name_idx").on(t.accountId, sql`lower(${t.name})`),
    uniqueIndex("roles_preset_idx")
      .on(t.accountId, t.preset)
      .where(sql`${t.preset} is not null`),
    check(
      "roles_preset_check",
      sql`${t.preset} in ('titolare','responsabile','collaboratore','cassa','marketing','sola_lettura')`,
    ),
    pgPolicy("roles_select", {
      for: "select",
      to: authenticatedRole,
      using: isMemberOf(t.accountId),
    }),
    pgPolicy("roles_insert", {
      for: "insert",
      to: authenticatedRole,
      withCheck: isOwnerOf(t.accountId),
    }),
    pgPolicy("roles_update", {
      for: "update",
      to: authenticatedRole,
      using: isOwnerOf(t.accountId),
      withCheck: isOwnerOf(t.accountId),
    }),
    pgPolicy("roles_delete", {
      for: "delete",
      to: authenticatedRole,
      using: isOwnerOf(t.accountId),
    }),
  ],
).enableRLS();

export const memberships = pgTable(
  "memberships",
  {
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.accountId, t.userId] }),
    index("memberships_role_idx").on(t.roleId),
    pgPolicy("memberships_select", {
      for: "select",
      to: authenticatedRole,
      using: isMemberOf(t.accountId),
    }),
    pgPolicy("memberships_insert", {
      for: "insert",
      to: authenticatedRole,
      withCheck: isOwnerOf(t.accountId),
    }),
    pgPolicy("memberships_update", {
      for: "update",
      to: authenticatedRole,
      using: isOwnerOf(t.accountId),
      withCheck: isOwnerOf(t.accountId),
    }),
    pgPolicy("memberships_delete", {
      for: "delete",
      to: authenticatedRole,
      using: isOwnerOf(t.accountId),
    }),
  ],
).enableRLS();
