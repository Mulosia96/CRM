import { sql } from "drizzle-orm";
import {
  check,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";
import { memberPolicies } from "./_policies";
import { accounts } from "./accounts";

/** A file read for import, kept on the server between the wizard steps; removed after the import or after a day. */
export const importUploads = pgTable(
  "import_uploads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    createdBy: uuid("created_by").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    fileName: text("file_name").notNull(),
    kind: text("kind").$type<"contact" | "company">().notNull(),
    headers: text("headers").array().notNull(),
    rows: jsonb("rows").$type<string[][]>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("import_uploads_kind_check", sql`${t.kind} in ('contact','company')`),
    ...memberPolicies("import_uploads", t.accountId),
  ],
).enableRLS();
