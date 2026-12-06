import { sql } from "drizzle-orm";
import {
  bigint,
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
import { memberPolicies } from "./_policies";
import { accounts } from "./accounts";

export type BulkKind =
  | "import"
  | "bulk_update"
  | "bulk_delete"
  | "bulk_tag"
  | "merge"
  | "ai_edit";

/** Every mass change is one operation, so it can be undone for 30 days. */
export const bulkOperations = pgTable(
  "bulk_operations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    kind: text("kind").$type<BulkKind>().notNull(),
    summary: text("summary").notNull(),
    createdBy: uuid("created_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    undoneAt: timestamp("undone_at", { withTimezone: true }),
    itemCount: integer("item_count").notNull().default(0),
  },
  (t) => [
    check(
      "bulk_operations_kind_check",
      sql`${t.kind} in ('import','bulk_update','bulk_delete','bulk_tag','merge','ai_edit')`,
    ),
    index("bulk_operations_account_idx").on(t.accountId, t.createdAt.desc()),
    ...memberPolicies("bulk_operations", t.accountId),
  ],
).enableRLS();

/**
 * One changed row. before = null → the operation created it; after = null → it (soft) deleted it.
 * entity_type is 'contact' | 'company' for records, or a relation: 'entity_tag', 'contact_company', 'timeline_event'.
 */
export const bulkOperationItems = pgTable(
  "bulk_operation_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Recording order: undo walks the items backwards. */
    seq: bigint("seq", { mode: "number" }).generatedAlwaysAsIdentity(),
    operationId: uuid("operation_id")
      .notNull()
      .references(() => bulkOperations.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    before: jsonb("before").$type<Record<string, unknown>>(),
    after: jsonb("after").$type<Record<string, unknown>>(),
  },
  (t) => [
    index("bulk_operation_items_operation_idx").on(t.operationId),
    index("bulk_operation_items_entity_idx").on(t.accountId, t.entityId),
    ...memberPolicies("bulk_operation_items", t.accountId),
  ],
).enableRLS();
