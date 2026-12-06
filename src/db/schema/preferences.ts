import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { authenticatedRole, authUsers } from "drizzle-orm/supabase";

export type ThemeChoice = "dark" | "light" | "system";

/**
 * Preferences of a person, valid in every account they belong to: so it has no account_id.
 * Each user reads and writes only their own row.
 */
export const userPreferences = pgTable(
  "user_preferences",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    theme: text("theme").$type<ThemeChoice>().notNull().default("dark"),
    navCollapsed: boolean("nav_collapsed").notNull().default(false),
    /** The email at 8 in the morning with the reminders of the day (plan tappa 7, Task 8). */
    morningEmail: boolean("morning_email").notNull().default(true),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => {
    const own = sql`${t.userId} = (select auth.uid())`;
    return [
      check(
        "user_preferences_theme_check",
        sql`${t.theme} in ('dark','light','system')`,
      ),
      pgPolicy("user_preferences_select", {
        for: "select",
        to: authenticatedRole,
        using: own,
      }),
      pgPolicy("user_preferences_insert", {
        for: "insert",
        to: authenticatedRole,
        withCheck: own,
      }),
      pgPolicy("user_preferences_update", {
        for: "update",
        to: authenticatedRole,
        using: own,
        withCheck: own,
      }),
    ];
  },
).enableRLS();
