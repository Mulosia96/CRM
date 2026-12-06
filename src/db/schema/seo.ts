import { sql } from 'drizzle-orm'
import { boolean, check, date, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { authUsers } from 'drizzle-orm/supabase'
import { mailPolicies, permissionPolicies } from './_policies'
import { accounts } from './accounts'
import { companies } from './contacts'

// Analisi SEO (tappa 15): the sites a business follows (its own or of its customers) and their analyses. The worker
// does the analysis (crm_mail, one account at a time) and repeats it every month (choice 4A). Area of permission 'seo'.

export type SeoScanStatus = 'queued' | 'running' | 'done' | 'failed'
export type SeoScanTrigger = 'manual' | 'monthly'

const seoAccess = { read: [['seo', 'view']] as ['seo', 'view'][], write: [['seo', 'edit']] as ['seo', 'edit'][] }

export const seoSites = pgTable(
  'seo_sites',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    /** The address as written, normalized (https://host/path, without #). */
    url: text('url').notNull(),
    /** The host without www, to find the same site twice. */
    host: text('host').notNull(),
    /** The title of the home page at the last analysis. */
    title: text('title'),
    companyId: uuid('company_id').references(() => companies.id, { onDelete: 'set null' }),
    ownerUserId: uuid('owner_user_id').references(() => authUsers.id, { onDelete: 'set null' }),
    /** Analysed again every month (choice 4A). */
    monthly: boolean('monthly').notNull().default(true),
    lastScore: integer('last_score'),
    lastScannedAt: timestamp('last_scanned_at', { withTimezone: true }),
    nextScanOn: date('next_scan_on'),
    createdBy: uuid('created_by').references(() => authUsers.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    check('seo_sites_url_check', sql`length(${t.url}) between 8 and 2000`),
    check('seo_sites_score_check', sql`${t.lastScore} is null or ${t.lastScore} between 0 and 100`),
    uniqueIndex('seo_sites_host_idx').on(t.accountId, t.host),
    index('seo_sites_company_idx').on(t.accountId, t.companyId),
    index('seo_sites_next_idx').on(t.nextScanOn),
    ...permissionPolicies('seo_sites', t.accountId, seoAccess),
    ...mailPolicies('seo_sites', t.accountId, ['select', 'update']),
  ],
).enableRLS()

export const seoScans = pgTable(
  'seo_scans',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    siteId: uuid('site_id')
      .notNull()
      .references(() => seoSites.id, { onDelete: 'cascade' }),
    status: text('status').$type<SeoScanStatus>().notNull().default('queued'),
    trigger: text('trigger').$type<SeoScanTrigger>().notNull().default('manual'),
    requestedBy: uuid('requested_by').references(() => authUsers.id, { onDelete: 'set null' }),
    errorCode: text('error_code'),
    finalUrl: text('final_url'),
    score: integer('score'),
    byGroup: jsonb('by_group').$type<Record<string, number | null>>(),
    /** The checks: id, group, weight, status, points, data (numbers and addresses, never the text of the pages). */
    checks: jsonb('checks').$type<unknown[]>(),
    pages: jsonb('pages').$type<{ url: string; status: number; ms: number }[]>(),
    pageSpeed: jsonb('page_speed').$type<Record<string, unknown> | null>(),
    comparison: jsonb('comparison').$type<{ delta: number; fixed: string[]; added: string[]; worse: string[] } | null>(),
    truncated: boolean('truncated').notNull().default(false),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    check('seo_scans_status_check', sql`${t.status} in ('queued', 'running', 'done', 'failed')`),
    check('seo_scans_trigger_check', sql`${t.trigger} in ('manual', 'monthly')`),
    check('seo_scans_score_check', sql`${t.score} is null or ${t.score} between 0 and 100`),
    index('seo_scans_site_idx').on(t.accountId, t.siteId, t.createdAt),
    index('seo_scans_queue_idx')
      .on(t.status, t.createdAt)
      .where(sql`${t.status} in ('queued', 'running')`),
    ...permissionPolicies('seo_scans', t.accountId, seoAccess),
    ...mailPolicies('seo_scans', t.accountId, ['select', 'insert', 'update']),
  ],
).enableRLS()
