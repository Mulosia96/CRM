import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";
import type { LandingContent } from "@/features/landing/blocks";
import { permissionPolicies, sitePolicies } from "./_policies";
import { accounts } from "./accounts";

export type LandingStatus = "draft" | "published" | "off";

/**
 * Landing pages (tappa 13, Task 3): the draft changes while the business works on it; "Pubblica" copies it into
 * `published`, which is the only version people see (a published page never changes by itself).
 */
export const landingPages = pgTable(
  "landing_pages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** The name in the link: …/p/<attività>/<slug>. */
    slug: text("slug").notNull(),
    status: text("status").$type<LandingStatus>().notNull().default("draft"),
    draft: jsonb("draft").$type<LandingContent>().notNull(),
    published: jsonb("published").$type<LandingContent>(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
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
      "landing_pages_status_check",
      sql`${t.status} in ('draft','published','off')`,
    ),
    check(
      "landing_pages_slug_check",
      sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(${t.slug}) <= 60`,
    ),
    uniqueIndex("landing_pages_slug_idx").on(t.accountId, t.slug),
    ...permissionPolicies("landing_pages", t.accountId, {
      write: [["sites", "edit"]],
    }),
    ...sitePolicies("landing_pages", t.accountId, ["select"]),
  ],
).enableRLS();

/** The business's own templates ("Salva come modello", Task 4). */
export const pageTemplates = pgTable(
  "page_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    content: jsonb("content").$type<LandingContent>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("page_templates_account_idx").on(t.accountId),
    ...permissionPolicies("page_templates", t.accountId, {
      write: [["sites", "edit"]],
    }),
  ],
).enableRLS();

/** Where the visits come from, read from utm_source (Task 7). */
export type VisitSource = "campaign" | "social" | "qr" | "other";

/**
 * Visits of the pages, counted per day and source without personal data (choice 4A+B): `visits` always, without
 * cookies; `people` only for visitors who accepted the cookie banner.
 */
export const pageVisits = pgTable(
  "page_visits",
  {
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    pageId: uuid("page_id")
      .notNull()
      .references(() => landingPages.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    source: text("source").$type<VisitSource>().notNull(),
    visits: integer("visits").notNull().default(0),
    people: integer("people").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.pageId, t.day, t.source] }),
    check(
      "page_visits_source_check",
      sql`${t.source} in ('campaign','social','qr','other')`,
    ),
    index("page_visits_account_idx").on(t.accountId, t.day),
    ...permissionPolicies("page_visits", t.accountId, {
      read: [
        ["sites", "view"],
        ["reports", "view"],
      ],
      write: [["sites", "edit"]],
    }),
    ...sitePolicies("page_visits", t.accountId, ["select", "insert", "update"]),
  ],
).enableRLS();
