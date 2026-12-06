import { sql } from 'drizzle-orm'
import { boolean, check, date, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { authUsers } from 'drizzle-orm/supabase'
import { mailPolicies, permissionPolicies } from './_policies'
import { accounts } from './accounts'
import { companies, contacts } from './contacts'
import { deals, quotes } from './sales'

// Contratti (tappa 14): what a customer pays for over time, when it ends, whether it renews by itself and by when
// it must be cancelled. Same permissions as the deals (choice 2B): area 'sales'. Money in cents, VAT excluded.

/** Kept in the table; "in scadenza" and "da rinnovare" are worked out from the dates (`contractState`). */
export type ContractStatus = 'draft' | 'active' | 'expired' | 'cancelled'
export type ContractFrequency = 'once' | 'month' | 'year'
export type ContractEventKind = 'created' | 'activated' | 'renewed' | 'cancelled' | 'expired' | 'alert_end' | 'alert_notice' | 'alert_renew' | 'reopened'

const salesAccess = { read: [['sales', 'view']] as ['sales', 'view'][], write: [['sales', 'edit']] as ['sales', 'edit'][] }

export const contracts = pgTable(
  'contracts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    /** Chosen from a list the business can widen (manutenzione, assistenza, abbonamento…). */
    kind: text('kind').notNull().default('Altro'),
    contactId: uuid('contact_id').references(() => contacts.id, { onDelete: 'set null' }),
    companyId: uuid('company_id').references(() => companies.id, { onDelete: 'set null' }),
    valueCents: integer('value_cents').notNull().default(0),
    frequency: text('frequency').$type<ContractFrequency>().notNull().default('year'),
    signedOn: date('signed_on'),
    startsOn: date('starts_on').notNull(),
    /** Null: without an end (no alerts, no renewal). */
    endsOn: date('ends_on'),
    tacitRenewal: boolean('tacit_renewal').notNull().default(false),
    /** How long a renewal lasts; null = as long as the contract. */
    renewalMonths: integer('renewal_months'),
    /** Days before the end by which a cancellation must arrive. */
    noticeDays: integer('notice_days').notNull().default(0),
    /** Alerts before the end (choice 5A: 60 and 30 days) and before the cancellation deadline (15). */
    alertDays: jsonb('alert_days')
      .$type<number[]>()
      .notNull()
      .default(sql`'[60, 30]'::jsonb`),
    noticeAlertDays: integer('notice_alert_days').default(15),
    ownerUserId: uuid('owner_user_id').references(() => authUsers.id, { onDelete: 'set null' }),
    status: text('status').$type<ContractStatus>().notNull().default('active'),
    cancelledOn: date('cancelled_on'),
    cancelReason: text('cancel_reason'),
    renewals: integer('renewals').notNull().default(0),
    dealId: uuid('deal_id').references(() => deals.id, { onDelete: 'set null' }),
    quoteId: uuid('quote_id').references(() => quotes.id, { onDelete: 'set null' }),
    notes: text('notes'),
    createdBy: uuid('created_by').references(() => authUsers.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    check('contracts_title_check', sql`length(trim(${t.title})) between 1 and 160`),
    check('contracts_kind_check', sql`length(trim(${t.kind})) between 1 and 40`),
    check('contracts_customer_check', sql`${t.contactId} is not null or ${t.companyId} is not null or ${t.status} <> 'active'`),
    check('contracts_value_check', sql`${t.valueCents} between 0 and 2000000000`),
    check('contracts_frequency_check', sql`${t.frequency} in ('once', 'month', 'year')`),
    check('contracts_status_check', sql`${t.status} in ('draft', 'active', 'expired', 'cancelled')`),
    check('contracts_dates_check', sql`${t.endsOn} is null or ${t.endsOn} >= ${t.startsOn}`),
    check('contracts_renewal_check', sql`${t.renewalMonths} is null or ${t.renewalMonths} between 1 and 120`),
    check('contracts_notice_check', sql`${t.noticeDays} between 0 and 365`),
    check('contracts_notice_alert_check', sql`${t.noticeAlertDays} is null or ${t.noticeAlertDays} between 0 and 180`),
    check('contracts_alert_days_check', sql`jsonb_typeof(${t.alertDays}) = 'array' and jsonb_array_length(${t.alertDays}) <= 4`),
    check('contracts_notes_check', sql`${t.notes} is null or length(${t.notes}) <= 4000`),
    check('contracts_cancel_reason_check', sql`${t.cancelReason} is null or length(${t.cancelReason}) <= 500`),
    index('contracts_account_idx').on(t.accountId, t.status, t.endsOn),
    index('contracts_contact_idx').on(t.accountId, t.contactId),
    index('contracts_company_idx').on(t.accountId, t.companyId),
    index('contracts_deal_idx').on(t.accountId, t.dealId),
    ...permissionPolicies('contracts', t.accountId, salesAccess),
    ...mailPolicies('contracts', t.accountId, ['select', 'update']),
  ],
).enableRLS()

/** Attachments: in the private bucket "contracts", under "<account>/"; read only through short signed links. */
export const contractFiles = pgTable(
  'contract_files',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    contractId: uuid('contract_id')
      .notNull()
      .references(() => contracts.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    path: text('path').notNull(),
    contentType: text('content_type').notNull(),
    size: integer('size').notNull(),
    uploadedBy: uuid('uploaded_by').references(() => authUsers.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    check('contract_files_name_check', sql`length(trim(${t.name})) between 1 and 200`),
    check('contract_files_size_check', sql`${t.size} between 1 and 10485760`),
    uniqueIndex('contract_files_path_idx').on(t.path),
    index('contract_files_contract_idx').on(t.accountId, t.contractId),
    ...permissionPolicies('contract_files', t.accountId, salesAccess),
  ],
).enableRLS()

/**
 * The history of a contract: created, renewed, cancelled, alerts sent. `key` makes an alert happen once only, also
 * when the worker starts again (for example "end:30:2027-06-30").
 */
export const contractEvents = pgTable(
  'contract_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    contractId: uuid('contract_id')
      .notNull()
      .references(() => contracts.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<ContractEventKind>().notNull(),
    key: text('key'),
    data: jsonb('data')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    userId: uuid('user_id').references(() => authUsers.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    uniqueIndex('contract_events_key_idx')
      .on(t.contractId, t.key)
      .where(sql`${t.key} is not null`),
    index('contract_events_contract_idx').on(t.accountId, t.contractId, t.createdAt),
    ...permissionPolicies('contract_events', t.accountId, salesAccess),
    ...mailPolicies('contract_events', t.accountId, ['select', 'insert']),
  ],
).enableRLS()
