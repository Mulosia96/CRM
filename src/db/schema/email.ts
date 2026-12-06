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
  isMemberOf,
  mailPolicies,
  mailRole,
  permissionPolicies,
  permittedTo,
  sitePolicies,
  siteRole,
} from "./_policies";
import { accounts } from "./accounts";
import { contacts } from "./contacts";
import { segments } from "./segments";
import { events } from "./events";
import { forms } from "./sites";
import { automationEnrollments, automations } from "./automations";
import { quotes } from "./sales";

/** Brand of the business applied to every email; one row per account (defaults apply when missing). */
export const emailSettings = pgTable(
  "email_settings",
  {
    accountId: uuid("account_id")
      .primaryKey()
      .references(() => accounts.id, { onDelete: "cascade" }),
    senderName: text("sender_name"),
    replyTo: text("reply_to"),
    logoUrl: text("logo_url"),
    primaryColor: text("primary_color"),
    footerText: text("footer_text"),
    website: text("website"),
    /** First real send of the account: starts the daily ramp-up. */
    firstSendAt: timestamp("first_send_at", { withTimezone: true }),
    /** Set by the worker when spam reports are too many; only the system clears it (trigger in the migration). */
    suspendedAt: timestamp("suspended_at", { withTimezone: true }),
    suspendedReason: text("suspended_reason"),
    /** Advice, not a limit (Simone, 2026-11-27): the summaries warn above this many promotional emails per person in 7 days. */
    weeklyAdvice: integer("weekly_advice").notNull().default(3),
    /** Promotional emails leave only in this window, Rome time (hours, end excluded). */
    sendFromHour: integer("send_from_hour").notNull().default(8),
    sendToHour: integer("send_to_hour").notNull().default(21),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "email_settings_color_check",
      sql`${t.primaryColor} is null or ${t.primaryColor} ~ '^#[0-9a-fA-F]{6}$'`,
    ),
    check(
      "email_settings_weekly_advice_check",
      sql`${t.weeklyAdvice} between 1 and 14`,
    ),
    check(
      "email_settings_window_check",
      sql`${t.sendFromHour} >= 0 and ${t.sendToHour} <= 24 and ${t.sendFromHour} < ${t.sendToHour}`,
    ),
    ...permissionPolicies("email_settings", t.accountId, {
      read: [["campaigns", "view"]],
      write: [["campaigns", "edit"]],
    }),
    ...mailPolicies("email_settings", t.accountId, [
      "select",
      "insert",
      "update",
    ]),
  ],
).enableRLS();

export type TemplateCategory =
  | "benvenuto"
  | "promozione"
  | "newsletter"
  | "evento"
  | "auguri"
  | "premio"
  | "altro";

/** Templates saved by the business (the ready-made ones live in code). */
export const emailTemplates = pgTable(
  "email_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    category: text("category")
      .$type<TemplateCategory>()
      .notNull()
      .default("altro"),
    subject: text("subject").notNull(),
    blocks: jsonb("blocks").$type<unknown[]>().notNull(),
    createdBy: uuid("created_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("email_templates_account_idx").on(t.accountId),
    ...permissionPolicies("email_templates", t.accountId, {
      read: [["campaigns", "view"]],
      write: [["campaigns", "edit"]],
    }),
  ],
).enableRLS();

/** A list people subscribe to ("Newsletter", "Offerte"). Linked to a segment, it takes in who enters the segment. */
export const mailingLists = pgTable(
  "mailing_lists",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    segmentId: uuid("segment_id").references(() => segments.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("mailing_lists_name_idx").on(
      t.accountId,
      sql`lower(${t.name})`,
    ),
    ...permissionPolicies("mailing_lists", t.accountId, {
      read: [
        ["lists", "view"],
        ["campaigns", "view"],
      ],
      write: [["lists", "edit"]],
    }),
    ...mailPolicies("mailing_lists", t.accountId, ["select"]),
    ...sitePolicies("mailing_lists", t.accountId, ["select"]),
  ],
).enableRLS();

export type SubscriptionStatus = "pending" | "subscribed" | "unsubscribed";
export type SubscriptionSource =
  | "manual"
  | "import"
  | "form"
  | "segment"
  | "automation"
  | "event";

export const listSubscriptions = pgTable(
  "list_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    listId: uuid("list_id")
      .notNull()
      .references(() => mailingLists.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    status: text("status").$type<SubscriptionStatus>().notNull(),
    source: text("source").$type<SubscriptionSource>().notNull(),
    /** The form the person used: its consent text is recorded when the subscription is confirmed. */
    formId: uuid("form_id").references(() => forms.id, {
      onDelete: "set null",
    }),
    subscribedAt: timestamp("subscribed_at", { withTimezone: true }),
    unsubscribedAt: timestamp("unsubscribed_at", { withTimezone: true }),
    confirmTokenHash: text("confirm_token_hash"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "list_subscriptions_status_check",
      sql`${t.status} in ('pending','subscribed','unsubscribed')`,
    ),
    check(
      "list_subscriptions_source_check",
      sql`${t.source} in ('manual','import','form','segment','automation','event')`,
    ),
    uniqueIndex("list_subscriptions_unique_idx").on(t.listId, t.contactId),
    index("list_subscriptions_contact_idx").on(t.accountId, t.contactId),
    ...permissionPolicies("list_subscriptions", t.accountId, {
      read: [
        ["lists", "view"],
        ["campaigns", "view"],
      ],
      write: [["lists", "edit"]],
    }),
    ...mailPolicies("list_subscriptions", t.accountId, [
      "select",
      "insert",
      "update",
    ]),
    ...sitePolicies("list_subscriptions", t.accountId, [
      "select",
      "insert",
      "update",
    ]),
  ],
).enableRLS();

/** What a campaign is for (tappa 11): it picks the examples, the templates shown first and the reports. */
export type CampaignKind =
  | "promo"
  | "newsletter"
  | "event"
  | "greetings"
  | "other";
export type CampaignStatus =
  | "draft"
  | "scheduled"
  | "sending"
  | "sent"
  | "cancelled"
  | "skipped";
export type Audience = {
  lists: string[];
  segments: string[];
  excludeLists: string[];
  excludeSegments: string[];
  /** Leave out who already got the advised number of promotional emails this week ("Togli queste persone dal pubblico"). */
  skipOverAdvice?: boolean;
};

export const campaigns = pgTable(
  "campaigns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kind: text("kind").$type<CampaignKind>().notNull().default("other"),
    status: text("status").$type<CampaignStatus>().notNull().default("draft"),
    subject: text("subject").notNull(),
    preheader: text("preheader"),
    blocks: jsonb("blocks").$type<unknown[]>().notNull(),
    audience: jsonb("audience")
      .$type<Audience>()
      .notNull()
      .default(
        sql`'{"lists":[],"segments":[],"excludeLists":[],"excludeSegments":[]}'::jsonb`,
      ),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    /** Step 4 of a draft (tappa 11): the day and time chosen, null = as soon as it is sent. Not a schedule until step 5. */
    plannedAt: timestamp("planned_at", { withTimezone: true }),
    /** False for a draft made from step 1 until a template or the blank page is chosen in step 3. */
    contentChosen: boolean("content_chosen").notNull().default(true),
    eventId: uuid("event_id").references(() => events.id, {
      onDelete: "set null",
    }),
    /** An issue of a newsletter with a fixed cadence (tappa 5): it leaves only if approved in time. */
    automationId: uuid("automation_id").references(() => automations.id, {
      onDelete: "set null",
    }),
    approvedBy: uuid("approved_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    /** Why a scheduled campaign could not leave (it went back to draft), shown on its page. */
    sendError: text("send_error"),
    /** Links of the email in the order they appear, frozen when the sending starts (click tokens point here). */
    links: text("links")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    createdBy: uuid("created_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    sentBy: uuid("sent_by").references(() => authUsers.id, {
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
      "campaigns_kind_check",
      sql`${t.kind} in ('promo','newsletter','event','greetings','other')`,
    ),
    check(
      "campaigns_status_check",
      sql`${t.status} in ('draft','scheduled','sending','sent','cancelled','skipped')`,
    ),
    index("campaigns_automation_idx").on(t.automationId),
    /** One issue of a newsletter per date, even with two workers. */
    uniqueIndex("campaigns_issue_idx")
      .on(t.automationId, t.scheduledAt)
      .where(sql`${t.automationId} is not null`),
    index("campaigns_account_idx").on(t.accountId, t.status),
    index("campaigns_due_idx")
      .on(t.scheduledAt)
      .where(sql`${t.status} = 'scheduled'`),
    ...permissionPolicies("campaigns", t.accountId, {
      read: [["campaigns", "view"]],
      write: [["campaigns", "edit"]],
    }),
    ...mailPolicies("campaigns", t.accountId, ["select", "insert", "update"]),
  ],
).enableRLS();

export type MessageKind =
  | "campaign"
  | "single"
  | "confirm"
  | "test"
  | "system"
  | "automation"
  | "quote"
  | "form";
export type MessageStatus =
  | "queued"
  | "sending"
  | "sent"
  | "delivered"
  | "bounced"
  | "complained"
  | "failed"
  | "interrupted"
  | "skipped";

/** Every email to send or sent: the queue (status) and the tracking of opens, clicks and unsubscriptions. */
export const emailMessages = pgTable(
  "email_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    campaignId: uuid("campaign_id").references(() => campaigns.id, {
      onDelete: "cascade",
    }),
    contactId: uuid("contact_id").references(() => contacts.id, {
      onDelete: "cascade",
    }),
    /** Emails of an automation: one per enrollment and step, never two. */
    automationId: uuid("automation_id").references(() => automations.id, {
      onDelete: "set null",
    }),
    enrollmentId: uuid("enrollment_id").references(
      () => automationEnrollments.id,
      { onDelete: "set null" },
    ),
    stepId: text("step_id"),
    /** A quote sent to the customer: the PDF is attached when the email leaves, from the quote's snapshot. */
    quoteId: uuid("quote_id").references(() => quotes.id, {
      onDelete: "set null",
    }),
    /** An email tied to a date (birthday...) does not leave after this moment. */
    notAfter: timestamp("not_after", { withTimezone: true }),
    toEmail: text("to_email").notNull(),
    kind: text("kind").$type<MessageKind>().notNull(),
    /** How a campaign recipient was admitted: through a list or only through a segment (checked again at sending and at one-click unsubscribe). */
    via: text("via").$type<"list" | "segment">(),
    status: text("status").$type<MessageStatus>().notNull().default("queued"),
    skipReason: text("skip_reason"),
    subject: text("subject").notNull(),
    /** Content for single, confirm, test and system emails (campaigns use the campaign's blocks). */
    body: jsonb("body").$type<Record<string, unknown>>(),
    links: text("links")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    providerId: text("provider_id"),
    queuedAt: timestamp("queued_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    openedAt: timestamp("opened_at", { withTimezone: true }),
    firstClickAt: timestamp("first_click_at", { withTimezone: true }),
    lastClickAt: timestamp("last_click_at", { withTimezone: true }),
    clicks: integer("clicks").notNull().default(0),
    unsubscribedAt: timestamp("unsubscribed_at", { withTimezone: true }),
    error: text("error"),
    createdBy: uuid("created_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
  },
  (t) => [
    check(
      "email_messages_kind_check",
      sql`${t.kind} in ('campaign','single','confirm','test','system','automation','quote','form')`,
    ),
    uniqueIndex("email_messages_enrollment_step_idx")
      .on(t.enrollmentId, t.stepId)
      .where(sql`${t.enrollmentId} is not null`),
    index("email_messages_automation_idx").on(t.automationId, t.status),
    index("email_messages_quote_idx")
      .on(t.quoteId)
      .where(sql`${t.quoteId} is not null`),
    check(
      "email_messages_status_check",
      sql`${t.status} in ('queued','sending','sent','delivered','bounced','complained','failed','interrupted','skipped')`,
    ),
    uniqueIndex("email_messages_campaign_contact_idx")
      .on(t.campaignId, t.contactId)
      .where(sql`${t.campaignId} is not null`),
    index("email_messages_queue_idx")
      .on(t.queuedAt)
      .where(sql`${t.status} = 'queued'`),
    index("email_messages_provider_idx").on(t.providerId),
    index("email_messages_contact_idx").on(t.accountId, t.contactId),
    index("email_messages_campaign_idx").on(t.campaignId, t.status),
    pgPolicy("email_messages_select", {
      for: "select",
      to: authenticatedRole,
      using: permittedTo(t.accountId, ["campaigns", "view"]),
    }),
    // Users only queue, as themselves, a single email to the address of the contact (contacts.edit, 50 a day) or a test email
    // to their own address (campaigns.edit, 10 an hour); everything else is the worker's. Functions in drizzle/0041.
    pgPolicy("email_messages_insert", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`${isMemberOf(t.accountId)} and ${t.status} = 'queued' and ${t.campaignId} is null and ${t.createdBy} = (select auth.uid()) and (
        (${t.kind} = 'single' and ${permittedTo(t.accountId, ["contacts", "edit"])} and ${t.contactId} is not null
          and ${t.toEmail} = (select c.email from public.contacts c where c.id = ${t.contactId} and c.account_id = ${t.accountId})
          and public.my_recent_emails('single', interval '1 day') < 50)
        or (${t.kind} = 'test' and ${permittedTo(t.accountId, ["campaigns", "edit"])} and lower(${t.toEmail}) = public.my_email()
          and public.my_recent_emails('test', interval '1 hour') < 10))`,
    }),
    ...mailPolicies("email_messages", t.accountId, [
      "select",
      "insert",
      "update",
      "delete",
    ]),
    // The site form queues the confirmation email of a subscription.
    pgPolicy("email_messages_site_insert", {
      for: "insert",
      to: siteRole,
      withCheck: sql`${t.accountId} = (select public.site_account_id()) and ${t.kind} = 'confirm'`,
    }),
  ],
).enableRLS();

/** Addresses that bounced for good: blocked for every business (the sending reputation is shared). */
export const emailSuppressions = pgTable(
  "email_suppressions",
  {
    email: text("email").primaryKey(),
    reason: text("reason").$type<"hard_bounce">().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "email_suppressions_lower_check",
      sql`${t.email} = lower(${t.email})`,
    ),
    pgPolicy("email_suppressions_mail_select", {
      for: "select",
      to: mailRole,
      using: sql`true`,
    }),
    pgPolicy("email_suppressions_mail_insert", {
      for: "insert",
      to: mailRole,
      withCheck: sql`true`,
    }),
  ],
).enableRLS();
