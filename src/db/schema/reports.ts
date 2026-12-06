import { sql, type SQL } from "drizzle-orm";
import {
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
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { authenticatedRole, authUsers } from "drizzle-orm/supabase";
import { isOwnerOf, permittedTo } from "./_policies";
import { accounts } from "./accounts";

// Reports and dashboards (tappa 6, design 2026-11-02 §7). A report is a ReportSpec (src/features/reports/spec.ts)
// compiled to one aggregated query; a dashboard is a grid of tiles, each showing a saved report.

export type DashboardKind = "custom" | "home";

/**
 * "I may see this row": reports.view, and owner of the account, or its creator, or one of the roles it is shown to.
 * The roles are ids of the `roles` table; `visible_to` empty means only the owner and the creator.
 */
function visibleTo(
  accountId: AnyPgColumn,
  createdBy: AnyPgColumn,
  roles: AnyPgColumn,
): SQL {
  return sql`(${permittedTo(accountId, ["reports", "view"])} and (${isOwnerOf(accountId)} or ${createdBy} = (select auth.uid())
    or exists (select 1 from public.memberships m where m.account_id = ${accountId} and m.user_id = (select auth.uid()) and m.role_id = any(${roles}))))`;
}

export const reports = pgTable(
  "reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    spec: jsonb("spec").$type<Record<string, unknown>>().notNull(),
    visibleTo: uuid("visible_to")
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    /** From the ready-made dashboard it was made with, if any. */
    templateKey: text("template_key"),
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
    index("reports_account_idx").on(t.accountId),
    check("reports_name_check", sql`length(trim(${t.name})) between 1 and 120`),
    pgPolicy("reports_select", {
      for: "select",
      to: authenticatedRole,
      using: visibleTo(t.accountId, t.createdBy, t.visibleTo),
    }),
    pgPolicy("reports_insert", {
      for: "insert",
      to: authenticatedRole,
      withCheck: permittedTo(t.accountId, ["reports", "edit"]),
    }),
    pgPolicy("reports_update", {
      for: "update",
      to: authenticatedRole,
      using: sql`${permittedTo(t.accountId, ["reports", "edit"])} and ${visibleTo(t.accountId, t.createdBy, t.visibleTo)}`,
      withCheck: permittedTo(t.accountId, ["reports", "edit"]),
    }),
    pgPolicy("reports_delete", {
      for: "delete",
      to: authenticatedRole,
      using: sql`${permittedTo(t.accountId, ["reports", "delete"])} and ${visibleTo(t.accountId, t.createdBy, t.visibleTo)}`,
    }),
  ],
).enableRLS();

export const dashboards = pgTable(
  "dashboards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** 'home' is the personal start page of `owner_user_id`; 'custom' is shared by roles. */
    kind: text("kind").$type<DashboardKind>().notNull().default("custom"),
    ownerUserId: uuid("owner_user_id").references(() => authUsers.id, {
      onDelete: "cascade",
    }),
    visibleTo: uuid("visible_to")
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    /** The period of the whole page (the reports that use time follow it). */
    period: text("period").notNull().default("30g"),
    templateKey: text("template_key"),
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
    index("dashboards_account_idx").on(t.accountId, t.kind),
    // One personal start page per person and account.
    uniqueIndex("dashboards_home_owner_uq")
      .on(t.accountId, t.ownerUserId)
      .where(sql`${t.kind} = 'home'`),
    check("dashboards_kind_check", sql`${t.kind} in ('custom','home')`),
    check(
      "dashboards_home_owner_check",
      sql`${t.kind} <> 'home' or ${t.ownerUserId} is not null`,
    ),
    check(
      "dashboards_name_check",
      sql`length(trim(${t.name})) between 1 and 120`,
    ),
    pgPolicy("dashboards_select", {
      for: "select",
      to: authenticatedRole,
      using: sql`case when ${t.kind} = 'home' then ${t.ownerUserId} = (select auth.uid()) and ${permittedTo(t.accountId, ["reports", "view"])}
        else ${visibleTo(t.accountId, t.createdBy, t.visibleTo)} end`,
    }),
    // The personal start page needs only reports.view; shared dashboards need reports.edit (delete: reports.delete).
    pgPolicy("dashboards_insert", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`case when ${t.kind} = 'home' then ${t.ownerUserId} = (select auth.uid()) and ${permittedTo(t.accountId, ["reports", "view"])}
        else ${permittedTo(t.accountId, ["reports", "edit"])} end`,
    }),
    pgPolicy("dashboards_update", {
      for: "update",
      to: authenticatedRole,
      using: sql`case when ${t.kind} = 'home' then ${t.ownerUserId} = (select auth.uid())
        else ${permittedTo(t.accountId, ["reports", "edit"])} and ${visibleTo(t.accountId, t.createdBy, t.visibleTo)} end`,
      withCheck: sql`case when ${t.kind} = 'home' then ${t.ownerUserId} = (select auth.uid())
        else ${permittedTo(t.accountId, ["reports", "edit"])} end`,
    }),
    pgPolicy("dashboards_delete", {
      for: "delete",
      to: authenticatedRole,
      using: sql`case when ${t.kind} = 'home' then ${t.ownerUserId} = (select auth.uid())
        else ${permittedTo(t.accountId, ["reports", "delete"])} and ${visibleTo(t.accountId, t.createdBy, t.visibleTo)} end`,
    }),
  ],
).enableRLS();

/** "This tile's dashboard is one I may see / change" (the dashboard's own policies decide). */
const dashboardVisible = (dashboardId: AnyPgColumn, accountId: AnyPgColumn) =>
  sql`exists (select 1 from public.dashboards d where d.id = ${dashboardId} and d.account_id = ${accountId})`;
const dashboardEditable = (dashboardId: AnyPgColumn, accountId: AnyPgColumn) =>
  sql`exists (select 1 from public.dashboards d where d.id = ${dashboardId} and d.account_id = ${accountId} and (case when d.kind = 'home' then d.owner_user_id = (select auth.uid())
    else d.account_id in (select public.permitted_account_ids('reports', 'edit')) end))`;

export const dashboardTiles = pgTable(
  "dashboard_tiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    dashboardId: uuid("dashboard_id")
      .notNull()
      .references(() => dashboards.id, { onDelete: "cascade" }),
    /** A saved report, or null for the fixed tiles of the start page (`builtin`). */
    reportId: uuid("report_id").references(() => reports.id, {
      onDelete: "cascade",
    }),
    /** Fixed tiles of the start page: 'todo', 'kpis', 'weekly'. */
    builtin: text("builtin"),
    position: integer("position").notNull(),
    width: integer("width").notNull().default(6),
    height: integer("height").notNull().default(2),
    title: text("title"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("dashboard_tiles_dashboard_idx").on(t.dashboardId, t.position),
    index("dashboard_tiles_report_idx").on(t.reportId),
    check(
      "dashboard_tiles_what_check",
      sql`(${t.reportId} is null) <> (${t.builtin} is null)`,
    ),
    check(
      "dashboard_tiles_builtin_check",
      sql`${t.builtin} is null or ${t.builtin} in ('todo','kpis','weekly')`,
    ),
    check("dashboard_tiles_width_check", sql`${t.width} in (3, 6, 9, 12)`),
    check("dashboard_tiles_height_check", sql`${t.height} between 1 and 4`),
    pgPolicy("dashboard_tiles_select", {
      for: "select",
      to: authenticatedRole,
      using: sql`${permittedTo(t.accountId, ["reports", "view"])} and ${dashboardVisible(t.dashboardId, t.accountId)}`,
    }),
    pgPolicy("dashboard_tiles_insert", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`${permittedTo(t.accountId, ["reports", "view"])} and ${dashboardEditable(t.dashboardId, t.accountId)}`,
    }),
    pgPolicy("dashboard_tiles_update", {
      for: "update",
      to: authenticatedRole,
      using: sql`${permittedTo(t.accountId, ["reports", "view"])} and ${dashboardEditable(t.dashboardId, t.accountId)}`,
      withCheck: sql`${permittedTo(t.accountId, ["reports", "view"])} and ${dashboardEditable(t.dashboardId, t.accountId)}`,
    }),
    pgPolicy("dashboard_tiles_delete", {
      for: "delete",
      to: authenticatedRole,
      using: sql`${permittedTo(t.accountId, ["reports", "view"])} and ${dashboardEditable(t.dashboardId, t.accountId)}`,
    }),
  ],
).enableRLS();
