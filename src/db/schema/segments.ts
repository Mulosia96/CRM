import { sql } from "drizzle-orm";
import {
  check,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";
import { mailPolicies, memberPolicies } from "./_policies";
import { accounts } from "./accounts";

/** Definition is stored as JSON (FilterGroup in features/segments/types.ts). */
export const segments = pgTable(
  "segments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    objectType: text("object_type").$type<"contact" | "company">().notNull(),
    kind: text("kind").$type<"dynamic" | "static">().notNull(),
    definition: jsonb("definition").$type<unknown>(),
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
      "segments_object_type_check",
      sql`${t.objectType} in ('contact','company')`,
    ),
    check("segments_kind_check", sql`${t.kind} in ('dynamic','static')`),
    index("segments_account_idx").on(t.accountId),
    ...memberPolicies("segments", t.accountId),
    ...mailPolicies("segments", t.accountId, ["select"]),
  ],
).enableRLS();

export const segmentMembers = pgTable(
  "segment_members",
  {
    segmentId: uuid("segment_id")
      .notNull()
      .references(() => segments.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    entityId: uuid("entity_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.segmentId, t.entityId] }),
    ...memberPolicies("segment_members", t.accountId),
    ...mailPolicies("segment_members", t.accountId, ["select"]),
  ],
).enableRLS();
