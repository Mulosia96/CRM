import { sql } from 'drizzle-orm'
import { check, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { authUsers } from 'drizzle-orm/supabase'
import { mailPolicies, permissionPolicies, sitePolicies } from './_policies'
import { accounts } from './accounts'
import { events } from './events'
import { landingPages } from './landing'
import { catalogItems } from './sales'

// Social (tappa 16, step 1): the posts prepared in the CRM, their calendar and the reminder at the right time. The CRM
// does not connect to any social network (choice 8A): it prepares, reminds and records. Area of permission 'social'.

/** Kept in the table; "da pubblicare" is worked out: scheduled and its time has come (`postState`). */
export type SocialPostStatus = 'draft' | 'scheduled' | 'published' | 'skipped'
export type SocialChannel = 'facebook' | 'instagram' | 'linkedin' | 'tiktok' | 'google' | 'altro'
/** Numbers written by hand after publishing (choice 6A), all optional. */
export type SocialPostStats = { reach?: number; likes?: number; comments?: number; shares?: number }

const socialAccess = { read: [['social', 'view']] as ['social', 'view'][], write: [['social', 'edit']] as ['social', 'edit'][] }

export const socialPosts = pgTable(
  'social_posts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    /** The internal title, never published. */
    title: text('title').notNull(),
    channels: jsonb('channels')
      .$type<SocialChannel[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** The common text; `channelTexts` holds the ones changed for a channel. */
    body: text('body').notNull().default(''),
    channelTexts: jsonb('channel_texts')
      .$type<Partial<Record<SocialChannel, string>>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    /** A link written by hand, or a landing page of the CRM (the utm are added by the CRM per channel). */
    link: text('link'),
    landingPageId: uuid('landing_page_id').references(() => landingPages.id, { onDelete: 'set null' }),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
    status: text('status').$type<SocialPostStatus>().notNull().default('draft'),
    ownerUserId: uuid('owner_user_id').references(() => authUsers.id, { onDelete: 'set null' }),
    eventId: uuid('event_id').references(() => events.id, { onDelete: 'set null' }),
    /** The occasions of Italy live in the code: their key, name and day are kept as they were. */
    occasionKey: text('occasion_key'),
    occasionName: text('occasion_name'),
    occasionDate: date('occasion_date'),
    productId: uuid('product_id').references(() => catalogItems.id, { onDelete: 'set null' }),
    /** Set once by the worker when the reminder went out (at most once, also if the worker starts again). */
    remindedAt: timestamp('reminded_at', { withTimezone: true }),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    publishedBy: uuid('published_by').references(() => authUsers.id, { onDelete: 'set null' }),
    /** The links of the published post, per channel (optional). */
    publishedUrls: jsonb('published_urls')
      .$type<Partial<Record<SocialChannel, string>>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    note: text('note'),
    stats: jsonb('stats')
      .$type<SocialPostStats>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdBy: uuid('created_by').references(() => authUsers.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    check('social_posts_title_check', sql`length(trim(${t.title})) between 1 and 160`),
    check('social_posts_body_check', sql`length(${t.body}) <= 10000`),
    check('social_posts_status_check', sql`${t.status} in ('draft', 'scheduled', 'published', 'skipped')`),
    check('social_posts_channels_check', sql`jsonb_typeof(${t.channels}) = 'array' and jsonb_array_length(${t.channels}) <= 6`),
    check('social_posts_scheduled_check', sql`${t.status} = 'draft' or ${t.scheduledAt} is not null`),
    check('social_posts_link_check', sql`${t.link} is null or length(${t.link}) <= 2000`),
    check('social_posts_note_check', sql`${t.note} is null or length(${t.note}) <= 2000`),
    index('social_posts_account_idx').on(t.accountId, t.scheduledAt),
    index('social_posts_due_idx')
      .on(t.scheduledAt)
      .where(sql`${t.status} = 'scheduled' and ${t.remindedAt} is null`),
    index('social_posts_event_idx').on(t.accountId, t.eventId),
    index('social_posts_product_idx').on(t.accountId, t.productId),
    index('social_posts_page_idx').on(t.accountId, t.landingPageId),
    ...permissionPolicies('social_posts', t.accountId, socialAccess),
    ...mailPolicies('social_posts', t.accountId, ['select', 'insert', 'update']),
    ...sitePolicies('social_posts', t.accountId, ['select']),
  ],
).enableRLS()

/** Photos and videos: in the private bucket "social-media", under "<account>/"; read only through short signed links. */
export const socialPostMedia = pgTable(
  'social_post_media',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    postId: uuid('post_id')
      .notNull()
      .references(() => socialPosts.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    path: text('path').notNull(),
    contentType: text('content_type').notNull(),
    size: integer('size').notNull(),
    width: integer('width'),
    height: integer('height'),
    position: integer('position').notNull().default(0),
    uploadedBy: uuid('uploaded_by').references(() => authUsers.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    check('social_post_media_name_check', sql`length(trim(${t.name})) between 1 and 200`),
    check('social_post_media_size_check', sql`${t.size} between 1 and 104857600`),
    check('social_post_media_type_check', sql`${t.contentType} in ('image/jpeg', 'image/png', 'image/webp', 'video/mp4')`),
    uniqueIndex('social_post_media_path_idx').on(t.path),
    index('social_post_media_post_idx').on(t.accountId, t.postId, t.position),
    ...permissionPolicies('social_post_media', t.accountId, socialAccess),
    ...mailPolicies('social_post_media', t.accountId, ['select']),
  ],
).enableRLS()

/** Visits of the landing pages that came from a post (utm_content=<post>), per day: no personal data. */
export const socialPostVisits = pgTable(
  'social_post_visits',
  {
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    postId: uuid('post_id')
      .notNull()
      .references(() => socialPosts.id, { onDelete: 'cascade' }),
    day: date('day').notNull(),
    channel: text('channel').$type<SocialChannel>().notNull(),
    visits: integer('visits').notNull().default(0),
  },
  t => [
    primaryKey({ columns: [t.postId, t.day, t.channel] }),
    index('social_post_visits_account_idx').on(t.accountId, t.day),
    ...permissionPolicies('social_post_visits', t.accountId, {
      read: [
        ['social', 'view'],
        ['reports', 'view'],
      ],
      write: [['social', 'edit']],
    }),
    ...sitePolicies('social_post_visits', t.accountId, ['select', 'insert', 'update']),
  ],
).enableRLS()
