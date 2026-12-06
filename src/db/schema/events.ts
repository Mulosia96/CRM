import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { mailPolicies, permissionPolicies } from "./_policies";
import { accounts } from "./accounts";
import { contacts } from "./contacts";

export type EventType = "promo" | "live";
export type EventPersonStatus = "invited" | "registered" | "present";

/** A promotion (anniversary, Black Friday) or a live event (a fair), with its people and campaigns (design §5.10). */
export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    type: text("type").$type<EventType>().notNull(),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on").notNull(),
    place: text("place"),
    notes: text("notes"),
    /** The mailing list where who signs up or comes to the event enters (tappa 10). Foreign key in migration 0093: email.ts already refers to events. */
    joinListId: uuid("join_list_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("events_type_check", sql`${t.type} in ('promo','live')`),
    check("events_dates_check", sql`${t.endsOn} >= ${t.startsOn}`),
    index("events_account_idx").on(t.accountId, t.startsOn),
    ...permissionPolicies("events", t.accountId, {
      read: [["campaigns", "view"]],
      write: [["campaigns", "edit"]],
    }),
    ...mailPolicies("events", t.accountId, ["select"]),
  ],
).enableRLS();

export const eventPeople = pgTable(
  "event_people",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    status: text("status").$type<EventPersonStatus>().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "event_people_status_check",
      sql`${t.status} in ('invited','registered','present')`,
    ),
    uniqueIndex("event_people_unique_idx").on(t.eventId, t.contactId),
    index("event_people_contact_idx").on(t.accountId, t.contactId),
    ...permissionPolicies("event_people", t.accountId, {
      read: [["campaigns", "view"]],
      write: [["campaigns", "edit"]],
    }),
    // The merge of two contacts moves event presence as the mail role (a role that merges may not edit events).
    ...mailPolicies("event_people", t.accountId, [
      "select",
      "insert",
      "update",
    ]),
  ],
).enableRLS();

/** Recurring dates of the business (its anniversary...), next to the Italian commercial dates kept in code. */
export const accountOccasions = pgTable(
  "account_occasions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    month: integer("month").notNull(),
    day: integer("day").notNull(),
  },
  (t) => [
    check(
      "account_occasions_date_check",
      sql`${t.month} between 1 and 12 and ${t.day} between 1 and 31`,
    ),
    ...permissionPolicies("account_occasions", t.accountId, {
      read: [["campaigns", "view"]],
      write: [["campaigns", "edit"]],
    }),
  ],
).enableRLS();
