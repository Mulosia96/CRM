import { sql } from 'drizzle-orm'
import { check, date, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { authUsers } from 'drizzle-orm/supabase'
import { mailPolicies, permissionPolicies } from './_policies'
import { accounts } from './accounts'
import { contacts } from './contacts'

// Farsi trovare (tappa 17): the market study (numbers only, choice 1A), the settings of the weekly posts and the
// link with the free analysis of the site, and the referrals (choice 3). Part `growth`, switched on from Simone's panel.

export type MarketStudyStatus = 'queued' | 'running' | 'done' | 'failed'
export type MarketAreaLevel = 'comune' | 'provincia' | 'regione'

/** Only numbers: never names, addresses, phones or websites of the businesses counted. */
export type MarketCounts = {
  total: number
  withSite: number
  socialOnly: number
  nothing: number
  /** The quick analysis of a sample of the sites (at most 15): averages and shares, no address kept. */
  sample?: { analysed: number; avgScore: number | null; noHttps: number; notMobile: number }
}

const settingsAccess = { read: [['settings', 'view']] as ['settings', 'view'][], write: [['settings', 'edit']] as ['settings', 'edit'][] }

export const marketStudies = pgTable(
  'market_studies',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    /** A sector key of `features/growth/sectors.ts`, or `tag` with `osmTag`. */
    sector: text('sector').notNull(),
    osmTag: text('osm_tag'),
    area: text('area').notNull(),
    areaLevel: text('area_level').$type<MarketAreaLevel>().notNull(),
    status: text('status').$type<MarketStudyStatus>().notNull().default('queued'),
    counts: jsonb('counts').$type<MarketCounts | null>(),
    errorCode: text('error_code'),
    requestedBy: uuid('requested_by').references(() => authUsers.id, { onDelete: 'set null' }),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    check('market_studies_status_check', sql`${t.status} in ('queued', 'running', 'done', 'failed')`),
    check('market_studies_level_check', sql`${t.areaLevel} in ('comune', 'provincia', 'regione')`),
    check('market_studies_area_check', sql`length(${t.area}) between 2 and 80`),
    index('market_studies_account_idx').on(t.accountId, t.createdAt),
    index('market_studies_queue_idx').on(t.status, t.createdAt),
    ...permissionPolicies('market_studies', t.accountId, settingsAccess),
    ...mailPolicies('market_studies', t.accountId, ['select', 'update']),
  ],
).enableRLS()

/** The weekly posts (Task 3) and the link with the analysis of the site (Task 1): one row per account. */
export type WeeklyPosts = { on: boolean; channels: string[]; days: number[]; time: string; link: string | null }

export const growthSettings = pgTable(
  'growth_settings',
  {
    accountId: uuid('account_id')
      .primaryKey()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    weekly: jsonb('weekly')
      .$type<WeeklyPosts>()
      .notNull()
      .default(sql`'{"on":false,"channels":["instagram","facebook"],"days":[2,4],"time":"12:30","link":null}'::jsonb`),
    /** Monday (Rome) of the last week prepared: once a week, even if the worker starts again. */
    lastWeek: date('last_week'),
    /** How many weekly posts were prepared: the next ones go on with the rotation of the texts. */
    rotation: integer('rotation').notNull().default(0),
    /** The form "Bozza gratis dall'analisi" prepared by the CRM. */
    formId: uuid('form_id'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [...permissionPolicies('growth_settings', t.accountId, settingsAccess), ...mailPolicies('growth_settings', t.accountId, ['select', 'update'])],
).enableRLS()

const contactsAccess = { read: [['contacts', 'view']] as ['contacts', 'view'][], write: [['contacts', 'edit']] as ['contacts', 'edit'][] }

/** The code of a person who recommends the business (choice 3): `?ref=CODE` on the free analysis. */
export const referralCodes = pgTable(
  'referral_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id')
      .notNull()
      .references(() => contacts.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    check('referral_codes_code_check', sql`${t.code} ~ '^[A-Z0-9-]{4,40}$'`),
    uniqueIndex('referral_codes_code_idx').on(t.accountId, t.code),
    uniqueIndex('referral_codes_contact_idx').on(t.accountId, t.contactId),
    ...permissionPolicies('referral_codes', t.accountId, contactsAccess),
    ...mailPolicies('referral_codes', t.accountId, ['select']),
  ],
).enableRLS()

export type ReferralStatus = 'pending' | 'earned' | 'given'

/** A person who arrived with a code: the gift is earned when they become a customer, and given by hand. */
export const referrals = pgTable(
  'referrals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    referrerContactId: uuid('referrer_contact_id')
      .notNull()
      .references(() => contacts.id, { onDelete: 'cascade' }),
    referredContactId: uuid('referred_contact_id')
      .notNull()
      .references(() => contacts.id, { onDelete: 'cascade' }),
    status: text('status').$type<ReferralStatus>().notNull().default('pending'),
    earnedAt: timestamp('earned_at', { withTimezone: true }),
    givenAt: timestamp('given_at', { withTimezone: true }),
    givenBy: uuid('given_by').references(() => authUsers.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    check('referrals_status_check', sql`${t.status} in ('pending', 'earned', 'given')`),
    check('referrals_not_self_check', sql`${t.referrerContactId} <> ${t.referredContactId}`),
    uniqueIndex('referrals_referred_idx').on(t.accountId, t.referredContactId),
    index('referrals_status_idx').on(t.status),
    ...permissionPolicies('referrals', t.accountId, contactsAccess),
    ...mailPolicies('referrals', t.accountId, ['select', 'insert', 'update']),
  ],
).enableRLS()
