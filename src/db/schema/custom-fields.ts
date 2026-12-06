import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authenticatedRole } from "drizzle-orm/supabase";
import { pgPolicy } from "drizzle-orm/pg-core";
import {
  isMemberOf,
  mailPolicies,
  memberPolicies,
  permissionPolicies,
  permittedTo,
  sitePolicies,
} from "./_policies";
import { accounts } from "./accounts";

export type CustomObjectType = "contact" | "company" | "deal";

export const customFieldDefs = pgTable(
  "custom_field_defs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    objectType: text("object_type").$type<CustomObjectType>().notNull(),
    key: text("key").notNull(),
    label: text("label").notNull(),
    type: text("type")
      .$type<"text" | "number" | "date" | "select" | "boolean">()
      .notNull(),
    options: text("options")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "custom_field_defs_object_type_check",
      sql`${t.objectType} in ('contact','company','deal')`,
    ),
    check(
      "custom_field_defs_type_check",
      sql`${t.type} in ('text','number','date','select','boolean')`,
    ),
    uniqueIndex("custom_field_defs_key_idx").on(
      t.accountId,
      t.objectType,
      t.key,
    ),
    ...permissionPolicies("custom_field_defs", t.accountId, {
      write: [["settings", "edit"]],
    }),
    ...mailPolicies("custom_field_defs", t.accountId, ["select"]),
    ...sitePolicies("custom_field_defs", t.accountId, ["select"]),
  ],
).enableRLS();

export const tags = pgTable(
  "tags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    color: text("color").notNull().default("slate"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("tags_name_idx").on(t.accountId, sql`lower(${t.name})`),
    // Tags are created while tagging a contact; renaming and deleting them is a setting.
    pgPolicy("tags_select", {
      for: "select",
      to: authenticatedRole,
      using: isMemberOf(t.accountId),
    }),
    pgPolicy("tags_insert", {
      for: "insert",
      to: authenticatedRole,
      withCheck: permittedTo(t.accountId, ["contacts", "edit"]),
    }),
    pgPolicy("tags_update", {
      for: "update",
      to: authenticatedRole,
      using: permittedTo(t.accountId, ["settings", "edit"]),
      withCheck: permittedTo(t.accountId, ["settings", "edit"]),
    }),
    pgPolicy("tags_delete", {
      for: "delete",
      to: authenticatedRole,
      using: permittedTo(t.accountId, ["settings", "edit"]),
    }),
    ...mailPolicies("tags", t.accountId, ["select"]),
  ],
).enableRLS();

export type TaggableType = "contact" | "company";

export const entityTags = pgTable(
  "entity_tags",
  {
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
    entityType: text("entity_type").$type<TaggableType>().notNull(),
    entityId: uuid("entity_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.tagId, t.entityType, t.entityId] }),
    check(
      "entity_tags_entity_type_check",
      sql`${t.entityType} in ('contact','company')`,
    ),
    index("entity_tags_entity_idx").on(t.accountId, t.entityType, t.entityId),
    ...memberPolicies("entity_tags", t.accountId),
    ...sitePolicies("entity_tags", t.accountId, ["select", "insert"]),
    ...mailPolicies("entity_tags", t.accountId, ["select", "insert", "delete"]),
  ],
).enableRLS();
