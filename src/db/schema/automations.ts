import { sql } from "drizzle-orm";
import {
  bigserial,
  check,
  index,
  integer,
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
import {
  isMemberOf,
  mailPolicies,
  permissionPolicies,
  permittedTo,
} from "./_policies";
import { accounts } from "./accounts";
import { contacts } from "./contacts";

// Automations (tappa 5, design 2026-11-02 §6). The schema of steps and the start are JSON validated in
// src/features/automations/schema.ts; the worker (crm_mail) moves people through the steps.

export type AutomationKind = "sequence" | "newsletter" | "trigger";
export type AutomationStatus = "draft" | "active" | "paused" | "off";
export type Reentry = "never" | "yearly" | "every";

export const automations = pgTable(
  "automations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kind: text("kind").$type<AutomationKind>().notNull(),
    status: text("status").$type<AutomationStatus>().notNull().default("draft"),
    /** What makes a person enter (Trigger in schema.ts). */
    trigger: jsonb("trigger").$type<Record<string, unknown>>().notNull(),
    /** The steps in a row, with the branches of "if… then…" (Step[] in schema.ts). */
    steps: jsonb("steps")
      .$type<unknown[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    reentry: text("reentry").$type<Reentry>().notNull().default("never"),
    reentryDays: integer("reentry_days"),
    /** Only for newsletters: when each issue leaves (Schedule in cadence.ts). */
    schedule: jsonb("schedule").$type<Record<string, unknown>>(),
    /** From the ready-made template it was made from, if any. */
    templateKey: text("template_key"),
    /** Grows at every save of an active automation (the steps already done stay done). */
    version: integer("version").notNull().default(1),
    activatedAt: timestamp("activated_at", { withTimezone: true }),
    activatedBy: uuid("activated_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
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
      "automations_kind_check",
      sql`${t.kind} in ('sequence','newsletter','trigger')`,
    ),
    check(
      "automations_status_check",
      sql`${t.status} in ('draft','active','paused','off')`,
    ),
    check(
      "automations_reentry_check",
      sql`${t.reentry} in ('never','yearly','every')`,
    ),
    check(
      "automations_reentry_days_check",
      sql`${t.reentry} <> 'every' or ${t.reentryDays} >= 1`,
    ),
    index("automations_account_idx").on(t.accountId, t.status),
    ...permissionPolicies("automations", t.accountId, {
      read: [["automations", "view"]],
      write: [["automations", "edit"]],
    }),
    ...mailPolicies("automations", t.accountId, ["select", "update"]),
  ],
).enableRLS();

/** The emails of an automation, made with the block editor of tappa 4. */
export const automationEmails = pgTable(
  "automation_emails",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    automationId: uuid("automation_id")
      .notNull()
      .references(() => automations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    subject: text("subject").notNull(),
    preheader: text("preheader"),
    blocks: jsonb("blocks").$type<unknown[]>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("automation_emails_automation_idx").on(t.automationId),
    ...permissionPolicies("automation_emails", t.accountId, {
      read: [["automations", "view"]],
      write: [["automations", "edit"]],
    }),
    ...mailPolicies("automation_emails", t.accountId, ["select"]),
  ],
).enableRLS();

export type EnrollmentStatus = "active" | "done" | "exited";

/** A person inside an automation: where they are and when they move on. Written only by the worker. */
export const automationEnrollments = pgTable(
  "automation_enrollments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    automationId: uuid("automation_id")
      .notNull()
      .references(() => automations.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    /** Makes an entry unique: the year for a birthday, 'once' for "never again", the day for "every time". */
    entryKey: text("entry_key").notNull(),
    status: text("status")
      .$type<EnrollmentStatus>()
      .notNull()
      .default("active"),
    exitReason: text("exit_reason"),
    /** The next step to run (null = from the first one); a step deleted meanwhile is skipped. */
    nextStepId: text("next_step_id"),
    wakeAt: timestamp("wake_at", { withTimezone: true }).notNull().defaultNow(),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    /** Where the person came from, for the consent rule: through a list or not. */
    via: text("via")
      .$type<"list" | "segment" | "other">()
      .notNull()
      .default("other"),
    listId: uuid("list_id"),
    /** Data of what made the person enter (the reward unlocked, the order...). */
    context: jsonb("context")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    enteredAt: timestamp("entered_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    check(
      "automation_enrollments_status_check",
      sql`${t.status} in ('active','done','exited')`,
    ),
    check(
      "automation_enrollments_via_check",
      sql`${t.via} in ('list','segment','other')`,
    ),
    uniqueIndex("automation_enrollments_entry_idx").on(
      t.automationId,
      t.contactId,
      t.entryKey,
    ),
    index("automation_enrollments_due_idx")
      .on(t.wakeAt)
      .where(sql`${t.status} = 'active'`),
    index("automation_enrollments_contact_idx").on(t.accountId, t.contactId),
    index("automation_enrollments_automation_idx").on(t.automationId, t.status),
    pgPolicy("automation_enrollments_select", {
      for: "select",
      to: authenticatedRole,
      using: permittedTo(t.accountId, ["automations", "view"]),
    }),
    ...mailPolicies("automation_enrollments", t.accountId, [
      "select",
      "insert",
      "update",
      "delete",
    ]),
  ],
).enableRLS();

/** One row per step done for an enrollment: a step is never done twice, even after a restart. */
export const automationStepRuns = pgTable(
  "automation_step_runs",
  {
    enrollmentId: uuid("enrollment_id")
      .notNull()
      .references(() => automationEnrollments.id, { onDelete: "cascade" }),
    stepId: text("step_id").notNull(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    /** What happened: 'sent' (email queued), 'yes'/'no' (branch), 'done', 'skipped: …'. */
    outcome: text("outcome").notNull(),
    doneAt: timestamp("done_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.enrollmentId, t.stepId] }),
    index("automation_step_runs_account_idx").on(t.accountId),
    pgPolicy("automation_step_runs_select", {
      for: "select",
      to: authenticatedRole,
      using: permittedTo(t.accountId, ["automations", "view"]),
    }),
    ...mailPolicies("automation_step_runs", t.accountId, [
      "select",
      "insert",
      "update",
      "delete",
    ]),
  ],
).enableRLS();

/**
 * What happened in the database that can make people enter an automation (tag added, list joined, order
 * completed...). Written by triggers (security definer), read by the worker; users never see it.
 */
export const automationSignals = pgTable(
  "automation_signals",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    contactId: uuid("contact_id").references(() => contacts.id, {
      onDelete: "cascade",
    }),
    data: jsonb("data")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
  },
  (t) => [
    index("automation_signals_pending_idx")
      .on(t.createdAt)
      .where(sql`${t.processedAt} is null`),
    index("automation_signals_contact_idx").on(t.accountId, t.contactId),
    ...mailPolicies("automation_signals", t.accountId, [
      "select",
      "update",
      "delete",
    ]),
  ],
).enableRLS();

/** Notices for one user inside the CRM (the "tell a colleague" step, newsletter issues to approve). */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    body: text("body"),
    href: text("href"),
    contactId: uuid("contact_id").references(() => contacts.id, {
      onDelete: "cascade",
    }),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("notifications_user_idx").on(
      t.userId,
      t.accountId,
      t.createdAt.desc(),
    ),
    pgPolicy("notifications_select", {
      for: "select",
      to: authenticatedRole,
      using: sql`${t.userId} = (select auth.uid()) and ${isMemberOf(t.accountId)}`,
    }),
    pgPolicy("notifications_update", {
      for: "update",
      to: authenticatedRole,
      using: sql`${t.userId} = (select auth.uid()) and ${isMemberOf(t.accountId)}`,
      withCheck: sql`${t.userId} = (select auth.uid()) and ${isMemberOf(t.accountId)}`,
    }),
    ...mailPolicies("notifications", t.accountId, [
      "select",
      "insert",
      "delete",
    ]),
  ],
).enableRLS();

/**
 * Who the hourly check already saw in the segments of an automation (segment_entered, sequences to a segment):
 * only who is new to that picture enters. Rewritten when the automation is switched on again.
 */
export const automationSegmentSeen = pgTable(
  "automation_segment_seen",
  {
    automationId: uuid("automation_id")
      .notNull()
      .references(() => automations.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.automationId, t.contactId] }),
    index("automation_segment_seen_account_idx").on(t.accountId),
    ...mailPolicies("automation_segment_seen", t.accountId, [
      "select",
      "insert",
      "delete",
    ]),
  ],
).enableRLS();

/** Small system table: when the daily and hourly automation checks last ran (no account data). */
export const automationRunsState = pgTable("automation_runs_state", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
}).enableRLS();

/**
 * "Metti in automazione" for more than 1,000 people at once (plan tappa 11, choice 8B): the people chosen, entered
 * by the worker in blocks; whoever asked gets a notice when it is done.
 */
export const automationManualJobs = pgTable(
  "automation_manual_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    automationId: uuid("automation_id")
      .notNull()
      .references(() => automations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    contactIds: uuid("contact_ids").array().notNull(),
    done: integer("done").notNull().default(0),
    entered: integer("entered").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    index("automation_manual_jobs_pending_idx")
      .on(t.createdAt)
      .where(sql`${t.finishedAt} is null`),
    ...permissionPolicies("automation_manual_jobs", t.accountId, {
      read: [["automations", "view"]],
      write: [["automations", "send"]],
    }),
    ...mailPolicies("automation_manual_jobs", t.accountId, [
      "select",
      "update",
    ]),
  ],
).enableRLS();
