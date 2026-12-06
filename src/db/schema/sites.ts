import { sql } from "drizzle-orm";
import type { Stage } from "@/features/stages/stages";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";
import { mailPolicies, permissionPolicies, sitePolicies } from "./_policies";
import { accounts } from "./accounts";
import { tags } from "./custom-fields";

/** Keys that connected sites use to call the API. Only the SHA-256 of the key is stored. */
export const siteKeys = pgTable(
  "site_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    prefix: text("prefix").notNull(),
    keyHash: text("key_hash").notNull().unique(),
    createdBy: uuid("created_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    index("site_keys_account_idx").on(t.accountId),
    ...permissionPolicies("site_keys", t.accountId, {
      write: [["sites", "edit"]],
    }),
  ],
).enableRLS();

/** The fields of the CRM a form can ask (tappa 13, Task 1), plus the custom fields of the people as `custom:<key>`. */
export type FormFieldKey =
  | "name"
  | "first_name"
  | "last_name"
  | "email"
  | "phone"
  | "company"
  | "city"
  | "province"
  | "birth_date"
  | "message"
  | `custom:${string}`;

/** One field of a form, in the order it is shown. */
export type FormItem = {
  key: FormFieldKey;
  label: string;
  required: boolean;
  help?: string;
};

/** What happens after a submission (tappa 13, Task 2): all optional. */
export type FormActions = {
  /** Stage the person moves to (only forward, like the automatic moves). */
  stage?: Stage;
  /** An automation that starts by hand: the person enters it. */
  automationId?: string;
  /** A task for a colleague: "Richiamare {{nome}}" in N days. */
  task?: { title: string; assignedUserId: string | null; inDays: number };
  /** A thank-you email (choice 7A): a service email, only to who just submitted. */
  thankYou?: { subject: string; preheader?: string; blocks: unknown[] };
  /** Another page where the visitor goes after sending, instead of the final message. */
  redirectUrl?: string;
  /** An event of the CRM: the person becomes "Iscritto". */
  eventId?: string;
  /** A deal in the first stage of the main pipeline (when sales are on). */
  createDeal?: boolean;
};

/** Forms pasted into a site: the public id is the form id (no key in the page). */
export const forms = pgTable(
  "forms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    items: jsonb("items")
      .$type<FormItem[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    actions: jsonb("actions")
      .$type<FormActions>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    /** The privacy notice of the business, linked under every form that collects data. */
    privacyUrl: text("privacy_url"),
    /** Submissions stopped by the anti-spam checks (Task 6): only a number, nothing of them is kept. */
    spamBlocked: integer("spam_blocked").notNull().default(0),
    requireConsentEmail: boolean("require_consent_email")
      .notNull()
      .default(false),
    consentText: text("consent_text"),
    tagId: uuid("tag_id").references(() => tags.id, { onDelete: "set null" }),
    /** Mailing list the form subscribes to, with a confirmation email (no foreign key: email.ts already refers to forms). */
    listId: uuid("list_id"),
    successMessage: text("success_message")
      .notNull()
      .default("Grazie! Ti ricontatteremo presto."),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "forms_items_check",
      sql`jsonb_typeof(${t.items}) = 'array' and jsonb_array_length(${t.items}) between 1 and 20`,
    ),
    index("forms_account_idx").on(t.accountId),
    ...permissionPolicies("forms", t.accountId, { write: [["sites", "edit"]] }),
    ...sitePolicies("forms", t.accountId, ["select"]),
    ...mailPolicies("forms", t.accountId, ["select"]),
  ],
).enableRLS();
