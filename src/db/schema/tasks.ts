import { sql, type SQL } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { authenticatedRole, authUsers } from "drizzle-orm/supabase";
import { accounts } from "./accounts";
import { automations } from "./automations";
import { companies, contacts } from "./contacts";
import { campaigns } from "./email";
import { deals } from "./sales";
import { isWritableMemberOf, mailPolicies, permittedTo } from "./_policies";

export const TASK_STATUSES = ["todo", "doing", "done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_PRIORITIES = ["low", "normal", "high"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

/** The links a person may set: only to things their role can see. */
function taskLinksAllowed(t: {
  accountId: AnyPgColumn;
  contactId: AnyPgColumn;
  companyId: AnyPgColumn;
  dealId: AnyPgColumn;
  campaignId: AnyPgColumn;
}): SQL {
  return sql`((${t.contactId} is null and ${t.companyId} is null) or ${permittedTo(t.accountId, ["contacts", "view"])})
    and (${t.dealId} is null or ${permittedTo(t.accountId, ["sales", "view"])})
    and (${t.campaignId} is null or ${permittedTo(t.accountId, ["campaigns", "view"])})`;
}

/**
 * Attività del team (plan tappa 10, Task 5; choice 5B: separate from the reminders, which stay personal).
 * Seen by everyone with tasks.view; changed with tasks.edit. Who can only view may move the tasks assigned to them
 * (the trigger task_guard lets them change only the status).
 */
export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    assignedUserId: uuid("assigned_user_id").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    /** The day, Rome time; optional. */
    dueOn: date("due_on"),
    /** Optional hour of the day, "HH:MM" Rome time. */
    dueTime: text("due_time"),
    priority: text("priority")
      .$type<TaskPriority>()
      .notNull()
      .default("normal"),
    status: text("status").$type<TaskStatus>().notNull().default("todo"),
    /** Order inside a column of the board. */
    position: integer("position").notNull().default(0),
    contactId: uuid("contact_id").references(() => contacts.id, {
      onDelete: "cascade",
    }),
    companyId: uuid("company_id").references(() => companies.id, {
      onDelete: "cascade",
    }),
    dealId: uuid("deal_id").references(() => deals.id, { onDelete: "cascade" }),
    campaignId: uuid("campaign_id").references(() => campaigns.id, {
      onDelete: "set null",
    }),
    /** Made by an automation step instead of a person. */
    automationId: uuid("automation_id").references(() => automations.id, {
      onDelete: "set null",
    }),
    /** The day the "due today" notice was sent, so it goes once. */
    dueNotifiedOn: date("due_notified_on"),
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
    check("tasks_title_check", sql`length(trim(${t.title})) between 1 and 200`),
    check(
      "tasks_description_check",
      sql`${t.description} is null or length(${t.description}) <= 4000`,
    ),
    check(
      "tasks_time_check",
      sql`${t.dueTime} is null or (${t.dueOn} is not null and ${t.dueTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')`,
    ),
    check(
      "tasks_priority_check",
      sql`${t.priority} in ('low', 'normal', 'high')`,
    ),
    check("tasks_status_check", sql`${t.status} in ('todo', 'doing', 'done')`),
    index("tasks_open_idx")
      .on(t.accountId, t.dueOn)
      .where(sql`${t.status} <> 'done'`),
    /** The worker looks for today's tasks of every account at each turn. */
    index("tasks_notice_idx")
      .on(t.dueOn)
      .where(
        sql`${t.status} <> 'done' and ${t.dueNotifiedOn} is null and ${t.assignedUserId} is not null`,
      ),
    index("tasks_assigned_idx").on(t.accountId, t.assignedUserId, t.status),
    index("tasks_contact_idx").on(t.accountId, t.contactId),
    index("tasks_company_idx").on(t.accountId, t.companyId),
    index("tasks_deal_idx").on(t.accountId, t.dealId),
    pgPolicy("tasks_select", {
      for: "select",
      to: authenticatedRole,
      using: permittedTo(t.accountId, ["tasks", "view"]),
    }),
    pgPolicy("tasks_insert", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`${t.createdBy} = (select auth.uid()) and ${permittedTo(t.accountId, ["tasks", "edit"])} and ${taskLinksAllowed(t)}`,
    }),
    pgPolicy("tasks_update", {
      for: "update",
      to: authenticatedRole,
      using: sql`${isWritableMemberOf(t.accountId)} and (${permittedTo(t.accountId, ["tasks", "edit"])} or (${t.assignedUserId} = (select auth.uid()) and ${permittedTo(t.accountId, ["tasks", "view"])}))`,
      withCheck: sql`${permittedTo(t.accountId, ["tasks", "view"])} and ${taskLinksAllowed(t)}`,
    }),
    pgPolicy("tasks_delete", {
      for: "delete",
      to: authenticatedRole,
      using: sql`${isWritableMemberOf(t.accountId)} and ${permittedTo(t.accountId, ["tasks", "delete"])}`,
    }),
    ...mailPolicies("tasks", t.accountId, ["select", "insert", "update"]),
  ],
).enableRLS();
