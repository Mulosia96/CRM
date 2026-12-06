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
import {
  isMemberOf,
  isWritableMemberOf,
  mailPolicies,
  permittedTo,
  sitePolicies,
} from "./_policies";
import { accounts } from "./accounts";

export type TimelineEntityType = "contact" | "company" | "deal";
export type TimelineKind =
  | "note"
  | "created"
  | "updated"
  | "imported"
  | "merged"
  | "consent_changed"
  | "company_linked"
  | "tag_added"
  | "order"
  | "points"
  | "loyalty_joined"
  | "form"
  | "email_sent"
  | "email_single"
  | "list_subscribed"
  | "list_unsubscribed"
  | "event_status"
  /** Sales (tappa 7): a deal created, moved, won or lost; a quote sent, opened, answered. Only with sales.view. */
  | "deal"
  | "quote"
  /** Fase del lead changed (tappa 10, Task 3), written by the trigger stage_history: { from, to, reason }. */
  | "stage";

export const timelineEvents = pgTable(
  "timeline_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    entityType: text("entity_type").$type<TimelineEntityType>().notNull(),
    entityId: uuid("entity_id").notNull(),
    kind: text("kind").$type<TimelineKind>().notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    actorUserId: uuid("actor_user_id").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    data: jsonb("data")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
  },
  (t) => [
    check(
      "timeline_events_entity_type_check",
      sql`${t.entityType} in ('contact','company','deal')`,
    ),
    index("timeline_events_entity_idx").on(
      t.accountId,
      t.entityType,
      t.entityId,
      t.occurredAt.desc(),
    ),
    // Members read the history, but orders, points and emails only with the role that sees them (same rule as hiddenKinds).
    pgPolicy("timeline_events_select", {
      for: "select",
      to: authenticatedRole,
      using: sql`${isMemberOf(t.accountId)} and (${t.entityType} <> 'deal' or ${permittedTo(t.accountId, ["sales", "view"])}) and (${t.kind} not in ('order', 'points', 'loyalty_joined', 'email_sent', 'email_single', 'deal', 'quote') or (${t.kind} in ('deal', 'quote') and ${permittedTo(t.accountId, ["sales", "view"])}) or (${t.kind} = 'order' and ${permittedTo(t.accountId, ["orders", "view"])}) or (${t.kind} in ('points', 'loyalty_joined') and ${permittedTo(t.accountId, ["loyalty_desk", "view"])}) or (${t.kind} in ('email_sent', 'email_single') and ${permittedTo(t.accountId, ["campaigns", "view"])}))`,
    }),
    pgPolicy("timeline_events_insert", {
      for: "insert",
      to: authenticatedRole,
      withCheck: isWritableMemberOf(t.accountId),
    }),
    pgPolicy("timeline_events_update", {
      for: "update",
      to: authenticatedRole,
      using: isWritableMemberOf(t.accountId),
      withCheck: isWritableMemberOf(t.accountId),
    }),
    pgPolicy("timeline_events_delete", {
      for: "delete",
      to: authenticatedRole,
      using: isWritableMemberOf(t.accountId),
    }),
    ...sitePolicies("timeline_events", t.accountId, ["insert"]),
    ...mailPolicies("timeline_events", t.accountId, ["insert"]),
  ],
).enableRLS();

export type AuditAction =
  | "export"
  | "bulk_delete"
  | "bulk_update"
  | "import"
  | "undo"
  | "erase_person"
  | "export_person"
  | "member_invited"
  | "member_role_changed"
  | "member_removed"
  | "role_created"
  | "role_updated"
  | "role_deleted"
  | "modules_changed"
  | "custom_field_deleted"
  | "account_export"
  | "site_key_created"
  | "site_key_revoked"
  | "automation_activated"
  | "automation_paused"
  | "automation_resumed"
  | "automation_off"
  | "automation_changed"
  | "report_created"
  | "report_deleted"
  | "dashboard_created"
  | "dashboard_shared"
  | "dashboard_deleted"
  | "deal_created"
  | "deal_stage_changed"
  | "deal_won"
  | "deal_lost"
  | "deal_deleted"
  | "quote_sent"
  | "quote_answered"
  | "quote_cancelled"
  | "catalog_changed"
  | "business_changed"
  | "pipeline_changed"
  | "legal_accepted"
  | "plan_changed"
  | "payment_failed"
  | "subscription_cancelled"
  | "subscription_resumed"
  | "support_access_granted"
  | "support_access_revoked"
  | "support_access_used"
  | "account_changed_by_admin"
  | "ai_settings_changed"
  | "ai_draft_used"
  | "ai_changes_saved"
  | "ai_segments_saved"
  | "stage_rules_changed";

/** Sensitive operations. Owners read it; members can only append; nobody edits or deletes. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    actorUserId: uuid("actor_user_id").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    action: text("action").$type<AuditAction>().notNull(),
    entityType: text("entity_type"),
    entityId: uuid("entity_id"),
    details: jsonb("details")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("audit_log_account_idx").on(t.accountId, t.createdAt.desc()),
    pgPolicy("audit_log_select", {
      for: "select",
      to: authenticatedRole,
      using: permittedTo(t.accountId, ["settings", "edit"]),
    }),
    pgPolicy("audit_log_insert", {
      for: "insert",
      to: authenticatedRole,
      withCheck: isMemberOf(t.accountId),
    }),
  ],
).enableRLS();
