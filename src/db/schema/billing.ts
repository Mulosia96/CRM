import { sql } from 'drizzle-orm'
import { boolean, check, index, integer, jsonb, pgPolicy, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { authenticatedRole } from 'drizzle-orm/supabase'
import { accounts } from './accounts'
import { siteKeys } from './sites'
import { isOwnerOf, sitePolicies } from './_policies'

export type PlanKey = 'base' | 'pro'
export type BillingPeriod = 'month' | 'year'
/**
 * trialing: free trial; active: paid (or free months); past_due: a payment failed and Stripe is retrying;
 * read_only: trial over without a plan, or not paid; cancelled: cancelled, data kept 30 days; suspended: by Simone.
 */
export type AccountPlanStatus = 'trialing' | 'active' | 'past_due' | 'read_only' | 'cancelled' | 'suspended'

/** Limits of a plan (design §5.15). null = no limit. aiCredits: AI credits of the month (plan tappa 9, Task 3), 0 = no assistant. */
export type PlanLimits = {
  users: number | null
  contacts: number | null
  emailsMonth: number | null
  automations: boolean
  aiCredits: number | null
  /** Purchase cost and price lists of the products (tappa 10, choice 4B): Pro yes, Base no. Missing = like automations. */
  productPricing?: boolean
  /** Landing pages published at the same time (tappa 13, choice 6A): Base 3, Pro without limit. Missing = no limit. */
  landingPages?: number | null
  /** Active contracts (tappa 14, choice 8C): Base 10, Pro without limit. Missing = no limit. */
  contracts?: number | null
  /** Analisi SEO (tappa 15, choice 7A): sites followed and analyses a month. Base 5 and 30, Pro 50 and 500. Missing = no limit. */
  seoSites?: number | null
  seoScansMonth?: number | null
  /** Social (tappa 16, choice 7A): posts scheduled a month and space for photos and videos. Base 30 and 1 GB, Pro without limit. */
  socialPostsMonth?: number | null
  socialStorageBytes?: number | null
}

/** The plans on sale, with prices and limits that Simone changes from his panel (plan tappa 8, Task 1). */
export const plans = pgTable(
  'plans',
  {
    key: text('key').$type<PlanKey>().primaryKey(),
    name: text('name').notNull(),
    monthlyCents: integer('monthly_cents').notNull(),
    yearlyCents: integer('yearly_cents').notNull(),
    limits: jsonb('limits').$type<PlanLimits>().notNull(),
    /** Price ids on Stripe, set when Stripe is connected (docs/stripe.md). */
    stripeMonthlyPrice: text('stripe_monthly_price'),
    stripeYearlyPrice: text('stripe_yearly_price'),
    active: boolean('active').notNull().default(true),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    check('plans_key_check', sql`${t.key} in ('base','pro')`),
    // Prices are public: everyone signed in may read them, nobody writes them from the app.
    pgPolicy('plans_select', { for: 'select', to: authenticatedRole, using: sql`true` }),
  ],
).enableRLS()

/** One per account: the truth about its plan, written only by the system (webhooks, daily job, Simone's panel). */
export const subscriptions = pgTable(
  'subscriptions',
  {
    accountId: uuid('account_id')
      .primaryKey()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    planKey: text('plan_key')
      .$type<PlanKey>()
      .notNull()
      .references(() => plans.key),
    period: text('period').$type<BillingPeriod>().notNull().default('month'),
    status: text('status').$type<AccountPlanStatus>().notNull(),
    trialEndsAt: timestamp('trial_ends_at', { withTimezone: true }),
    currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }),
    /** Cancelled at the end of the period (still working until then). */
    cancelAt: timestamp('cancel_at', { withTimezone: true }),
    /** When a cancelled or never-paid account is deleted for good. */
    deleteAfter: timestamp('delete_after', { withTimezone: true }),
    /** Free months given by Simone: until then the account works whatever Stripe says. */
    freeUntil: timestamp('free_until', { withTimezone: true }),
    /** Limits above those of the plan, given by Simone. */
    customLimits: jsonb('custom_limits').$type<Partial<PlanLimits>>(),
    stripeCustomerId: text('stripe_customer_id'),
    stripeSubscriptionId: text('stripe_subscription_id'),
    /** Stripe time of the last event applied: an older event never overwrites a newer one. */
    lastEventAt: timestamp('last_event_at', { withTimezone: true }),
    suspendedReason: text('suspended_reason'),
    /** The state before Simone suspended the account: it goes back to it when he lifts the suspension. */
    suspendedFrom: text('suspended_from').$type<AccountPlanStatus>(),
    /** A payment that takes days to confirm (SEPA direct debit): the plan works meanwhile. */
    paymentPending: boolean('payment_pending').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    check('subscriptions_status_check', sql`${t.status} in ('trialing','active','past_due','read_only','cancelled','suspended')`),
    check('subscriptions_period_check', sql`${t.period} in ('month','year')`),
    index('subscriptions_stripe_customer_idx').on(t.stripeCustomerId),
    pgPolicy('subscriptions_select', { for: 'select', to: authenticatedRole, using: isOwnerOf(t.accountId) }),
  ],
).enableRLS()

/** Every payment event received, once (the Stripe id is the key): no user reads or writes it. */
export const billingEvents = pgTable(
  'billing_events',
  {
    id: text('id').primaryKey(),
    type: text('type').notNull(),
    accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    /** Only what is needed to understand the event later: never card, PayPal or bank data. */
    summary: jsonb('summary').$type<Record<string, unknown>>().notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [index('billing_events_account_idx').on(t.accountId, t.occurredAt)],
).enableRLS()

export type HeldKind = 'contact' | 'order' | 'order_update' | 'enroll' | 'birthday' | 'form'

/**
 * What a connected site or a public form sent while the account was read-only or over its plan limit (plan tappa 8,
 * Task 6): kept as it arrived, the owner imports it when there is room; deleted after 30 days.
 */
export const heldSiteRequests = pgTable(
  'held_site_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<HeldKind>().notNull(),
    /** The order's externalId or the form id, when the request needs one. */
    target: text('target'),
    /** The key that sent it (null for public forms): the import records it as the site would have. */
    siteKeyId: uuid('site_key_id').references(() => siteKeys.id, { onDelete: 'set null' }),
    body: jsonb('body').notNull(),
    reason: text('reason').$type<'read_only' | 'limit'>().notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    check('held_site_requests_kind_check', sql`${t.kind} in ('contact','order','order_update','enroll','birthday','form')`),
    index('held_site_requests_account_idx').on(t.accountId, t.receivedAt),
    pgPolicy('held_site_requests_select', { for: 'select', to: authenticatedRole, using: isOwnerOf(t.accountId) }),
    pgPolicy('held_site_requests_delete', { for: 'delete', to: authenticatedRole, using: isOwnerOf(t.accountId) }),
    ...sitePolicies('held_site_requests', t.accountId, ['insert']),
  ],
).enableRLS()

/**
 * The only trace of an account deleted for good (plan tappa 8, Task 7): its id, its plan and when. No name, no email.
 * Nobody reads it from the app.
 */
export const deletedAccounts = pgTable('deleted_accounts', {
  accountId: uuid('account_id').primaryKey(),
  planKey: text('plan_key').$type<PlanKey>(),
  createdAt: timestamp('created_at', { withTimezone: true }),
  deletedAt: timestamp('deleted_at', { withTimezone: true }).notNull().defaultNow(),
}).enableRLS()
