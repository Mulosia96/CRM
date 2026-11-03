import { sql } from 'drizzle-orm'
import { boolean, check, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { authUsers } from 'drizzle-orm/supabase'
import { mailPolicies, permissionPolicies, sitePolicies } from './_policies'
import { accounts } from './accounts'
import { tags } from './custom-fields'

/** Keys that connected sites use to call the API. Only the SHA-256 of the key is stored. */
export const siteKeys = pgTable(
  'site_keys',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    prefix: text('prefix').notNull(),
    keyHash: text('key_hash').notNull().unique(),
    createdBy: uuid('created_by').references(() => authUsers.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  t => [index('site_keys_account_idx').on(t.accountId), ...permissionPolicies('site_keys', t.accountId, { write: [['sites', 'edit']] })],
).enableRLS()

export type FormField = 'name' | 'email' | 'phone' | 'message'

/** Forms pasted into a site: the public id is the form id (no key in the page). */
export const forms = pgTable(
  'forms',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    fields: text('fields').array().$type<FormField[]>().notNull(),
    requireConsentEmail: boolean('require_consent_email').notNull().default(false),
    consentText: text('consent_text'),
    tagId: uuid('tag_id').references(() => tags.id, { onDelete: 'set null' }),
    /** Mailing list the form subscribes to, with a confirmation email (no foreign key: email.ts already refers to forms). */
    listId: uuid('list_id'),
    successMessage: text('success_message').notNull().default('Grazie! Ti ricontatteremo presto.'),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    check('forms_fields_check', sql`${t.fields} <@ array['name','email','phone','message']::text[] and cardinality(${t.fields}) > 0`),
    index('forms_account_idx').on(t.accountId),
    ...permissionPolicies('forms', t.accountId, { write: [['sites', 'edit']] }),
    ...sitePolicies('forms', t.accountId, ['select']),
    ...mailPolicies('forms', t.accountId, ['select']),
  ],
).enableRLS()
