import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { authenticatedRole, authUsers } from "drizzle-orm/supabase";
import { isOwnerOf } from "./_policies";
import { accounts } from "./accounts";

/** The jobs of the assistant (plan tappa 9) and the help chat. */
export const AI_TASKS = [
  "email",
  "tidy",
  "fill",
  "duplicates",
  "card",
  "report",
  "segments",
  "help",
] as const;
export type AiTask = (typeof AI_TASKS)[number];

/** reserved: credits held while the request runs; done: used; failed: nothing counted. */
export type AiUsageStatus = "reserved" | "done" | "failed";

/**
 * One request to the AI (plan tappa 9, Tasks 2 and 3): credits of the month and what it really cost. Never the text
 * of the request or of the answer. Written only by the system; the owner reads the lines of the account.
 */
export const aiUsage = pgTable(
  "ai_usage",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    task: text("task").$type<AiTask>().notNull(),
    status: text("status").$type<AiUsageStatus>().notNull().default("reserved"),
    credits: integer("credits").notNull(),
    model: text("model"),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
    cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
    /** Estimated cost in millionths of a US dollar. */
    costMicroUsd: integer("cost_micro_usd").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("ai_usage_account_idx").on(t.accountId, t.createdAt),
    check(
      "ai_usage_task_check",
      sql`${t.task} in ('email','tidy','fill','duplicates','card','report','segments','help')`,
    ),
    check(
      "ai_usage_status_check",
      sql`${t.status} in ('reserved','done','failed')`,
    ),
    check("ai_usage_credits_check", sql`${t.credits} >= 0`),
    pgPolicy("ai_usage_select", {
      for: "select",
      to: authenticatedRole,
      using: isOwnerOf(t.accountId),
    }),
  ],
).enableRLS();
