import 'server-only'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { and, asc, desc, eq, gt, gte, inArray, lt, lte, sql, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import { adminDb } from '@/db/admin'
import { withSiteDb, withUserDb, type Tx } from '@/db/client'
import {
  accounts,
  catalogItems,
  emailSettings,
  events,
  landingPages,
  memberships,
  socialPostMedia,
  socialPosts,
  socialPostVisits,
  type SocialChannel,
  type SocialPostStats,
  type SocialPostStatus,
} from '@/db/schema'
import { planOf } from '@/features/billing/limits'
import { accountWritable } from '@/features/billing/writable'
import { pagePath, publicBase } from '@/features/landing/service'
import { can, requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { romeDay, romeLocalToUtc, utcToRomeLocal } from '@/lib/rome-time'
import type { ServiceCtx } from '@/lib/service-ctx'
import { isLate, isPhoto, isVideo, mediaProblem, postState, SOCIAL_CHANNELS, type SocialPostState } from './channels'

// Social (tappa 16): the service of the pages. Drafts need "edit"; scheduling, moving a scheduled post and marking it
// published or skipped need "send"; deleting the posts of the others needs "delete" (own posts: "edit" is enough).

const uuid = z.string().uuid()
const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/
const DAY = /^\d{4}-\d{2}-\d{2}$/

export const postInput = z
  .object({
    title: z.string().trim().min(1, 'Dai un titolo al post (lo vedi solo tu)').max(160),
    channels: z.array(z.enum(SOCIAL_CHANNELS)).min(1, 'Scegli almeno un canale').max(6),
    body: z.string().max(10000, 'Il testo è troppo lungo').default(''),
    channelTexts: z.partialRecord(z.enum(SOCIAL_CHANNELS), z.string().max(10000)).default({}),
    link: z.string().trim().max(2000).nullable().optional(),
    landingPageId: uuid.nullable().optional(),
    /** Rome time, as in a datetime-local field. */
    scheduledAt: z.string().regex(LOCAL, 'Data e ora non valide').nullable().optional(),
    status: z.enum(['draft', 'scheduled']).default('draft'),
    ownerUserId: uuid.nullable().optional(),
    eventId: uuid.nullable().optional(),
    occasion: z
      .object({ key: z.string().max(80), name: z.string().trim().min(1).max(120), date: z.string().regex(DAY) })
      .nullable()
      .optional(),
    productId: uuid.nullable().optional(),
  })
  .superRefine((v, c) => {
    if (v.status === 'scheduled' && !v.scheduledAt) c.addIssue({ code: 'custom', message: 'Scegli il giorno e l’ora del post' })
    if (v.link && !/^(https?:\/\/)?[\w-]+(\.[\w-]+)+/i.test(v.link)) c.addIssue({ code: 'custom', message: 'Il link non sembra un indirizzo' })
  })
export type PostInput = z.input<typeof postInput>

export type PostRow = {
  id: string
  title: string
  channels: SocialChannel[]
  body: string
  status: SocialPostStatus
  state: SocialPostState
  late: boolean
  scheduledAt: Date | null
  ownerUserId: string | null
  createdBy: string | null
  eventId: string | null
  productId: string | null
  landingPageId: string | null
  occasionName: string | null
  mediaCount: number
  publishedAt: Date | null
}

export type PostFilters = { from?: Date; to?: Date; channel?: SocialChannel; state?: SocialPostState; ownerUserId?: string; q?: string; limit?: number }

const mediaCount = sql<number>`(select count(*)::int from social_post_media m where m.post_id = "social_posts"."id")`

const rowCols = {
  id: socialPosts.id,
  title: socialPosts.title,
  channels: socialPosts.channels,
  body: socialPosts.body,
  status: socialPosts.status,
  scheduledAt: socialPosts.scheduledAt,
  ownerUserId: socialPosts.ownerUserId,
  createdBy: socialPosts.createdBy,
  eventId: socialPosts.eventId,
  productId: socialPosts.productId,
  landingPageId: socialPosts.landingPageId,
  occasionName: socialPosts.occasionName,
  mediaCount,
  publishedAt: socialPosts.publishedAt,
}

type RawRow = Omit<PostRow, 'state' | 'late'>
const withState = (r: RawRow, now: Date): PostRow => ({ ...r, state: postState(r, now), late: isLate(r, now) })

export async function listPosts(tx: Tx, accountId: string, f: PostFilters = {}, now = new Date()): Promise<PostRow[]> {
  const where: (SQL | undefined)[] = [eq(socialPosts.accountId, accountId)]
  if (f.from) where.push(gte(socialPosts.scheduledAt, f.from))
  if (f.to) where.push(lt(socialPosts.scheduledAt, f.to))
  if (f.channel) where.push(sql`${socialPosts.channels} ? ${f.channel}`)
  if (f.ownerUserId) where.push(eq(socialPosts.ownerUserId, f.ownerUserId))
  if (f.q) where.push(sql`(${socialPosts.title} ilike ${'%' + f.q + '%'} or ${socialPosts.body} ilike ${'%' + f.q + '%'})`)
  if (f.state === 'due') where.push(and(eq(socialPosts.status, 'scheduled'), lte(socialPosts.scheduledAt, now)))
  else if (f.state === 'scheduled') where.push(and(eq(socialPosts.status, 'scheduled'), gt(socialPosts.scheduledAt, now)))
  else if (f.state) where.push(eq(socialPosts.status, f.state))
  const rows = await tx
    .select(rowCols)
    .from(socialPosts)
    .where(and(...where))
    .orderBy(sql`${socialPosts.scheduledAt} desc nulls first`, desc(socialPosts.createdAt))
    .limit(f.limit ?? 2000)
  return rows.map(r => withState(r, now))
}

/** The posts tied to an event, a product or a landing page ("Post" box on their pages, "Collegato a"). */
export async function postsOf(tx: Tx, accountId: string, of: { eventId?: string; productId?: string; landingPageId?: string }, now = new Date()) {
  const col = of.eventId ? socialPosts.eventId : of.productId ? socialPosts.productId : socialPosts.landingPageId
  const id = of.eventId ?? of.productId ?? of.landingPageId
  if (!id || !uuid.safeParse(id).success) return []
  const rows = await tx
    .select(rowCols)
    .from(socialPosts)
    .where(and(eq(socialPosts.accountId, accountId), eq(col, id)))
    .orderBy(sql`${socialPosts.scheduledAt} desc nulls first`)
    .limit(50)
  return rows.map(r => withState(r, now))
}

export type PostMedia = { id: string; name: string; contentType: string; size: number; width: number | null; height: number | null; url: string | null }

export type PostFull = PostRow & {
  channelTexts: Partial<Record<SocialChannel, string>>
  link: string | null
  landingPageName: string | null
  landingPagePath: string | null
  occasionKey: string | null
  occasionDate: string | null
  eventName: string | null
  productName: string | null
  publishedUrls: Partial<Record<SocialChannel, string>>
  note: string | null
  stats: SocialPostStats
  remindedAt: Date | null
  media: PostMedia[]
}

export async function getPost(tx: Tx, accountId: string, id: string, now = new Date()): Promise<PostFull | null> {
  if (!uuid.safeParse(id).success) return null
  const [p] = await tx
    .select({
      ...rowCols,
      channelTexts: socialPosts.channelTexts,
      link: socialPosts.link,
      occasionKey: socialPosts.occasionKey,
      occasionDate: socialPosts.occasionDate,
      publishedUrls: socialPosts.publishedUrls,
      note: socialPosts.note,
      stats: socialPosts.stats,
      remindedAt: socialPosts.remindedAt,
      landingPageName: landingPages.name,
      landingSlug: landingPages.slug,
      landingStatus: landingPages.status,
      accountSlug: accounts.publicSlug,
      productName: catalogItems.name,
    })
    .from(socialPosts)
    .innerJoin(accounts, eq(accounts.id, socialPosts.accountId))
    .leftJoin(landingPages, eq(landingPages.id, socialPosts.landingPageId))
    .leftJoin(catalogItems, eq(catalogItems.id, socialPosts.productId))
    .where(and(eq(socialPosts.accountId, accountId), eq(socialPosts.id, id)))
  if (!p) return null
  // The event only for who can see the events (campaigns.view): RLS hides it otherwise.
  const [ev] = p.eventId ? await tx.select({ name: events.name }).from(events).where(eq(events.id, p.eventId)) : []
  const media = await tx
    .select({
      id: socialPostMedia.id,
      name: socialPostMedia.name,
      path: socialPostMedia.path,
      contentType: socialPostMedia.contentType,
      size: socialPostMedia.size,
      width: socialPostMedia.width,
      height: socialPostMedia.height,
    })
    .from(socialPostMedia)
    .where(and(eq(socialPostMedia.accountId, accountId), eq(socialPostMedia.postId, id)))
    .orderBy(asc(socialPostMedia.position), asc(socialPostMedia.createdAt))
  const urls = await signedUrls(media.map(m => m.path))
  const { landingSlug, landingStatus, accountSlug, ...rest } = p
  return {
    ...withState(rest, now),
    ...rest,
    state: postState(rest, now),
    late: isLate(rest, now),
    landingPagePath: landingSlug && accountSlug && landingStatus === 'published' ? pagePath(accountSlug, landingSlug) : null,
    eventName: ev?.name ?? null,
    media: media.map(({ path, ...m }) => ({ ...m, url: urls.get(path) ?? null })),
  }
}

/** The link that goes in the post: the one written, or the address of the landing page of the CRM. */
export function postLink(p: Pick<PostFull, 'link' | 'landingPagePath'>): string | null {
  if (p.landingPagePath) return `${publicBase()}${p.landingPagePath}`
  return p.link || null
}

// --- Limits (choice 7A) ---------------------------------------------------------------------------------------------

/** Base: up to 30 posts scheduled in a Rome month (scheduled or published), counted on the month of the post. */
export async function postRoom(accountId: string, at: Date, except?: string): Promise<ActionResult<null>> {
  const plan = await planOf(accountId)
  const limit = plan?.limits.socialPostsMonth ?? null
  if (limit === null || limit === undefined) return ok(null)
  const month = romeDay(at).slice(0, 7)
  const from = romeLocalToUtc(`${month}-01T00:00`)
  const [y, m] = month.split('-').map(Number)
  const to = romeLocalToUtc(`${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01T00:00`)
  const [{ n }] = await adminDb
    .select({ n: sql<number>`count(*)::int` })
    .from(socialPosts)
    .where(
      and(
        eq(socialPosts.accountId, accountId),
        inArray(socialPosts.status, ['scheduled', 'published']),
        gte(socialPosts.scheduledAt, from),
        lt(socialPosts.scheduledAt, to),
        except ? sql`${socialPosts.id} <> ${except}` : undefined,
      ),
    )
  if (n + 1 <= limit) return ok(null)
  const upgrade = plan?.planKey === 'base' ? 'passa al piano Pro, oppure lascialo in bozza' : 'scrivi all’assistenza'
  return fail(`Il piano ${plan?.planName ?? ''} programma fino a ${limit} post al mese: per questo ${upgrade}.`, 'limit_reached')
}

/** Base: 1 GB of photos and videos in all. */
export async function storageRoom(accountId: string, adding: number): Promise<ActionResult<null>> {
  const plan = await planOf(accountId)
  const limit = plan?.limits.socialStorageBytes ?? null
  if (limit === null || limit === undefined) return ok(null)
  const used = await storageUsed(accountId)
  if (used + adding <= limit) return ok(null)
  const gb = (limit / 1024 ** 3).toLocaleString('it-IT', { maximumFractionDigits: 1 })
  const upgrade = plan?.planKey === 'base' ? 'passa al piano Pro, oppure elimina le foto dei post vecchi' : 'scrivi all’assistenza'
  return fail(`Il piano ${plan?.planName ?? ''} tiene fino a ${gb} GB di foto e video dei post: ${upgrade}.`, 'limit_reached')
}

export async function storageUsed(accountId: string): Promise<number> {
  const [{ n }] = await adminDb
    .select({ n: sql<number>`coalesce(sum(${socialPostMedia.size}), 0)::bigint` })
    .from(socialPostMedia)
    .where(eq(socialPostMedia.accountId, accountId))
  return Number(n)
}

// --- Writing -------------------------------------------------------------------------------------------------------

async function writable(ctx: ServiceCtx, action: 'edit' | 'send' = 'edit'): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'social', action)
  if (denied) return denied
  if (!(await accountWritable(ctx.accountId))) return fail('Il CRM è in sola lettura: i post non si cambiano', 'forbidden')
  return ok(null)
}

const SEND_DENIED = 'Puoi scrivere le bozze: per programmare o segnare pubblicato un post chiedi al titolare.'

async function checkLinks(tx: Tx, accountId: string, v: z.output<typeof postInput>): Promise<string | null> {
  if (v.ownerUserId) {
    const [m] = await tx
      .select({ id: memberships.userId })
      .from(memberships)
      .where(and(eq(memberships.accountId, accountId), eq(memberships.userId, v.ownerUserId)))
    if (!m) return 'Il responsabile non fa parte del team'
  }
  if (v.eventId) {
    const [e] = await tx
      .select({ id: events.id })
      .from(events)
      .where(and(eq(events.accountId, accountId), eq(events.id, v.eventId)))
    if (!e) return 'Evento non trovato'
  }
  if (v.productId) {
    const [p] = await tx
      .select({ id: catalogItems.id })
      .from(catalogItems)
      .where(and(eq(catalogItems.accountId, accountId), eq(catalogItems.id, v.productId)))
    if (!p) return 'Prodotto non trovato'
  }
  if (v.landingPageId) {
    const [p] = await tx
      .select({ id: landingPages.id })
      .from(landingPages)
      .where(and(eq(landingPages.accountId, accountId), eq(landingPages.id, v.landingPageId)))
    if (!p) return 'Landing page non trovata'
  }
  return null
}

function values(v: z.output<typeof postInput>) {
  const channelTexts = Object.fromEntries(Object.entries(v.channelTexts).filter(([k, t]) => v.channels.includes(k as SocialChannel) && t !== v.body))
  return {
    title: v.title,
    channels: v.channels,
    body: v.body,
    channelTexts,
    link: v.landingPageId ? null : v.link || null,
    landingPageId: v.landingPageId ?? null,
    scheduledAt: v.scheduledAt ? romeLocalToUtc(v.scheduledAt) : null,
    status: v.status,
    eventId: v.eventId ?? null,
    productId: v.productId ?? null,
    occasionKey: v.occasion?.key || null,
    occasionName: v.occasion?.name ?? null,
    occasionDate: v.occasion?.date ?? null,
  }
}

export async function createPostFor(ctx: ServiceCtx, input: PostInput): Promise<ActionResult<{ id: string }>> {
  const can0 = await writable(ctx)
  if (!can0.ok) return can0
  const parsed = postInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Post non valido', 'invalid')
  const v = parsed.data
  const row = values(v)
  if (v.status === 'scheduled') {
    if (!can(ctx.role, 'social', 'send')) return fail(SEND_DENIED, 'forbidden')
    const room = await postRoom(ctx.accountId, row.scheduledAt!)
    if (!room.ok) return room
  }
  return withUserDb(ctx.userId, async tx => {
    const bad = await checkLinks(tx, ctx.accountId, v)
    if (bad) return fail(bad, 'invalid')
    const [p] = await tx
      .insert(socialPosts)
      .values({ accountId: ctx.accountId, ...row, ownerUserId: v.ownerUserId === undefined ? ctx.userId : v.ownerUserId, createdBy: ctx.userId })
      .returning({ id: socialPosts.id })
    return ok({ id: p.id })
  })
}

type Current = { status: SocialPostStatus; scheduledAt: Date | null; createdBy: string | null }

async function current(ctx: ServiceCtx, id: string): Promise<Current | null> {
  if (!uuid.safeParse(id).success) return null
  const [p] = await withUserDb(ctx.userId, tx =>
    tx
      .select({ status: socialPosts.status, scheduledAt: socialPosts.scheduledAt, createdBy: socialPosts.createdBy })
      .from(socialPosts)
      .where(and(eq(socialPosts.accountId, ctx.accountId), eq(socialPosts.id, id))),
  )
  return p ?? null
}

export async function updatePostFor(ctx: ServiceCtx, id: string, input: PostInput): Promise<ActionResult<null>> {
  const can0 = await writable(ctx)
  if (!can0.ok) return can0
  const parsed = postInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Post non valido', 'invalid')
  const v = parsed.data
  const old = await current(ctx, id)
  if (!old) return fail('Post non trovato', 'not_found')
  if (old.status === 'published' || old.status === 'skipped') {
    // A published post keeps its status: only the text, the links and the title change (for the record).
    v.status = 'scheduled'
    if (!old.scheduledAt) return fail('Post non valido', 'invalid')
  }
  const row = values(v)
  const status: SocialPostStatus = old.status === 'published' || old.status === 'skipped' ? old.status : v.status
  const moved = row.scheduledAt?.getTime() !== old.scheduledAt?.getTime()
  if ((old.status === 'scheduled' || status === 'scheduled') && (moved || old.status !== status) && !can(ctx.role, 'social', 'send'))
    return fail(SEND_DENIED, 'forbidden')
  if (status === 'scheduled' && (old.status !== 'scheduled' || moved)) {
    const room = await postRoom(ctx.accountId, row.scheduledAt!, id)
    if (!room.ok) return room
  }
  return withUserDb(ctx.userId, async tx => {
    const bad = await checkLinks(tx, ctx.accountId, v)
    if (bad) return fail(bad, 'invalid')
    await tx
      .update(socialPosts)
      .set({
        ...row,
        status,
        ownerUserId: v.ownerUserId ?? null,
        // A new time is a new reminder.
        ...(status === 'scheduled' && moved ? { remindedAt: null } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(socialPosts.accountId, ctx.accountId), eq(socialPosts.id, id)))
    return ok(null)
  })
}

/** Dragging on the calendar: another day, same hour (Rome). Gives back the time before, for "Annulla". */
export async function movePostFor(ctx: ServiceCtx, id: string, to: string): Promise<ActionResult<{ before: string | null }>> {
  const can0 = await writable(ctx)
  if (!can0.ok) return can0
  if (!DAY.test(to) && !LOCAL.test(to)) return fail('Giorno non valido', 'invalid')
  const old = await current(ctx, id)
  if (!old) return fail('Post non trovato', 'not_found')
  if (old.status === 'published' || old.status === 'skipped') return fail('Un post già pubblicato o saltato non si sposta', 'invalid')
  if (old.status === 'scheduled' && !can(ctx.role, 'social', 'send')) return fail(SEND_DENIED, 'forbidden')
  const before = old.scheduledAt ? utcToRomeLocal(old.scheduledAt) : null
  const local = LOCAL.test(to) ? to : `${to}T${before ? before.slice(11) : '10:00'}`
  const at = romeLocalToUtc(local)
  if (old.status === 'scheduled') {
    const room = await postRoom(ctx.accountId, at, id)
    if (!room.ok) return room
  }
  await withUserDb(ctx.userId, tx =>
    tx
      .update(socialPosts)
      .set({ scheduledAt: at, remindedAt: null, updatedAt: new Date() })
      .where(and(eq(socialPosts.accountId, ctx.accountId), eq(socialPosts.id, id))),
  )
  return ok({ before })
}

export async function deletePostFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'social', 'edit')
  if (denied) return denied
  if (!(await accountWritable(ctx.accountId))) return fail('Il CRM è in sola lettura: i post non si cambiano', 'forbidden')
  const old = await current(ctx, id)
  if (!old) return fail('Post non trovato', 'not_found')
  if (old.createdBy !== ctx.userId && !can(ctx.role, 'social', 'delete')) return fail('Puoi eliminare solo i post scritti da te', 'forbidden')
  const paths = await withUserDb(ctx.userId, async tx => {
    const media = await tx
      .select({ path: socialPostMedia.path })
      .from(socialPostMedia)
      .where(and(eq(socialPostMedia.accountId, ctx.accountId), eq(socialPostMedia.postId, id)))
    await tx.delete(socialPosts).where(and(eq(socialPosts.accountId, ctx.accountId), eq(socialPosts.id, id)))
    return media.map(m => m.path)
  })
  if (paths.length) await storage().remove(paths)
  return ok(null)
}

const publishInput = z.object({
  urls: z.partialRecord(z.enum(SOCIAL_CHANNELS), z.string().trim().max(2000)).default({}),
  note: z.string().trim().max(2000).nullable().optional(),
})

/** "Segna pubblicato", with the links of the post (optional). */
export async function markPublishedFor(ctx: ServiceCtx, id: string, input: z.input<typeof publishInput> = {}): Promise<ActionResult<null>> {
  const can0 = await writable(ctx, 'send')
  if (!can0.ok) return can0
  const parsed = publishInput.safeParse(input)
  if (!parsed.success) return fail('Link non valido', 'invalid')
  const urls = Object.fromEntries(Object.entries(parsed.data.urls).filter(([, u]) => u))
  for (const u of Object.values(urls)) if (!/^https?:\/\/\S+$/i.test(u)) return fail('Il link del post deve iniziare con https://', 'invalid')
  const old = await current(ctx, id)
  if (!old) return fail('Post non trovato', 'not_found')
  if (old.status === 'published') return fail('Il post è già segnato pubblicato', 'invalid')
  const now = new Date()
  if (!old.scheduledAt || old.status === 'draft') {
    const room = await postRoom(ctx.accountId, old.scheduledAt ?? now, id)
    if (!room.ok) return room
  }
  await withUserDb(ctx.userId, tx =>
    tx
      .update(socialPosts)
      .set({
        status: 'published',
        publishedAt: now,
        publishedBy: ctx.userId,
        publishedUrls: urls,
        note: parsed.data.note || null,
        scheduledAt: old.scheduledAt ?? now,
        remindedAt: sql`coalesce(${socialPosts.remindedAt}, ${now.toISOString()}::timestamptz)`,
        updatedAt: now,
      })
      .where(and(eq(socialPosts.accountId, ctx.accountId), eq(socialPosts.id, id))),
  )
  return ok(null)
}

export async function skipPostFor(ctx: ServiceCtx, id: string, note?: string | null): Promise<ActionResult<null>> {
  const can0 = await writable(ctx, 'send')
  if (!can0.ok) return can0
  const old = await current(ctx, id)
  if (!old) return fail('Post non trovato', 'not_found')
  if (old.status !== 'scheduled') return fail('Si salta solo un post programmato', 'invalid')
  await withUserDb(ctx.userId, tx =>
    tx
      .update(socialPosts)
      .set({ status: 'skipped', note: note?.trim().slice(0, 2000) || null, remindedAt: sql`coalesce(${socialPosts.remindedAt}, now())`, updatedAt: new Date() })
      .where(and(eq(socialPosts.accountId, ctx.accountId), eq(socialPosts.id, id))),
  )
  return ok(null)
}

/** Back to draft (from scheduled, published by mistake or skipped). */
export async function backToDraftFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const can0 = await writable(ctx, 'send')
  if (!can0.ok) return can0
  const old = await current(ctx, id)
  if (!old) return fail('Post non trovato', 'not_found')
  await withUserDb(ctx.userId, tx =>
    tx
      .update(socialPosts)
      .set({ status: 'draft', publishedAt: null, publishedBy: null, publishedUrls: {}, remindedAt: null, updatedAt: new Date() })
      .where(and(eq(socialPosts.accountId, ctx.accountId), eq(socialPosts.id, id))),
  )
  return ok(null)
}

const count = z.number().int().min(0).max(1_000_000_000).nullable().optional()
const statsInput = z.object({ reach: count, likes: count, comments: count, shares: count })

/** The numbers written by hand (choice 6A), all optional. */
export async function saveStatsFor(ctx: ServiceCtx, id: string, input: z.input<typeof statsInput>): Promise<ActionResult<null>> {
  const can0 = await writable(ctx)
  if (!can0.ok) return can0
  const parsed = statsInput.safeParse(input)
  if (!parsed.success) return fail('Scrivi numeri interi, da 0 in su', 'invalid')
  const stats = Object.fromEntries(Object.entries(parsed.data).filter(([, n]) => n !== null && n !== undefined)) as SocialPostStats
  const r = await withUserDb(ctx.userId, tx =>
    tx
      .update(socialPosts)
      .set({ stats, updatedAt: new Date() })
      .where(and(eq(socialPosts.accountId, ctx.accountId), eq(socialPosts.id, id), eq(socialPosts.status, 'published')))
      .returning({ id: socialPosts.id }),
  )
  if (r.length === 0) return fail('I numeri si scrivono su un post pubblicato', 'invalid')
  return ok(null)
}

// --- Photos and videos (choice 3A) ----------------------------------------------------------------------------------

const BUCKET = 'social-media'
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4' }

const storage = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).storage.from(BUCKET)

async function signedUrls(paths: string[], download = false): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (paths.length === 0) return out
  if (download) {
    for (const p of paths) {
      const { data } = await storage().createSignedUrl(p, 300, { download: true })
      if (data) out.set(p, data.signedUrl)
    }
    return out
  }
  const { data } = await storage().createSignedUrls(paths, 300)
  for (const d of data ?? []) if (d.path && d.signedUrl) out.set(d.path, d.signedUrl)
  return out
}

async function mediaOf(ctx: ServiceCtx, postId: string) {
  return withUserDb(ctx.userId, async tx => {
    const [p] = await tx
      .select({ id: socialPosts.id })
      .from(socialPosts)
      .where(and(eq(socialPosts.accountId, ctx.accountId), eq(socialPosts.id, postId)))
    if (!p) return null
    return tx
      .select({ contentType: socialPostMedia.contentType, position: socialPostMedia.position })
      .from(socialPostMedia)
      .where(and(eq(socialPostMedia.accountId, ctx.accountId), eq(socialPostMedia.postId, postId)))
  })
}

const fileMeta = z.object({
  name: z.string().trim().min(1).max(300),
  type: z.string().max(60),
  size: z.number().int().min(1),
  width: z.number().int().min(1).max(20000).nullable().optional(),
  height: z.number().int().min(1).max(20000).nullable().optional(),
})
export type FileMeta = z.input<typeof fileMeta>

/**
 * Step 1 of an upload: the checks, then a signed link where the browser sends the file directly (a video of 100 MB
 * does not pass through the server). The row is written only in step 2, once the file is there.
 */
export async function prepareMediaUploadFor(ctx: ServiceCtx, postId: string, meta: FileMeta): Promise<ActionResult<{ path: string; token: string }>> {
  const can0 = await writable(ctx)
  if (!can0.ok) return can0
  const parsed = fileMeta.safeParse(meta)
  if (!parsed.success) return fail('File non valido', 'invalid')
  const existing = await mediaOf(ctx, postId)
  if (!existing) return fail('Post non trovato', 'not_found')
  const problem = mediaProblem({ type: parsed.data.type, size: parsed.data.size }, existing)
  if (problem) return fail(problem, 'invalid')
  const room = await storageRoom(ctx.accountId, parsed.data.size)
  if (!room.ok) return room
  const path = `${ctx.accountId}/${postId}-${randomUUID()}.${EXT[parsed.data.type]}`
  const { data, error } = await storage().createSignedUploadUrl(path)
  if (error || !data) return fail('Non è stato possibile preparare il caricamento. Riprova.', 'invalid')
  return ok({ path, token: data.token })
}

/** Step 2: the file is in the bucket (size and type read from the storage, not from the browser). */
export async function confirmMediaFor(ctx: ServiceCtx, postId: string, path: string, meta: FileMeta): Promise<ActionResult<{ id: string }>> {
  const can0 = await writable(ctx)
  if (!can0.ok) return can0
  const parsed = fileMeta.safeParse(meta)
  if (!parsed.success || !uuid.safeParse(postId).success) return fail('File non valido', 'invalid')
  if (!path.startsWith(`${ctx.accountId}/${postId}-`) || path.includes('..')) return fail('File non valido', 'invalid')
  const { data: info, error } = await storage().info(path)
  if (error || !info) return fail('Il file non è arrivato: riprova a caricarlo', 'invalid')
  const size = Number(info.size ?? parsed.data.size)
  const type = (info.contentType ?? parsed.data.type).split(';')[0]
  const existing = await mediaOf(ctx, postId)
  const problem = existing ? mediaProblem({ type, size }, existing) : 'Post non trovato'
  if (problem) {
    await storage().remove([path])
    return fail(problem, 'invalid')
  }
  const name = parsed.data.name.replace(/[\\/]/g, '_').slice(0, 200)
  try {
    return await withUserDb(ctx.userId, async tx => {
      const [row] = await tx
        .insert(socialPostMedia)
        .values({
          accountId: ctx.accountId,
          postId,
          name,
          path,
          contentType: type,
          size,
          width: isPhoto(type) ? (parsed.data.width ?? null) : null,
          height: isPhoto(type) ? (parsed.data.height ?? null) : null,
          position: Math.max(-1, ...existing!.map(m => m.position)) + 1,
          uploadedBy: ctx.userId,
        })
        .returning({ id: socialPostMedia.id })
      return ok({ id: row.id })
    })
  } catch (e) {
    await storage().remove([path])
    throw e
  }
}

/** "Usa la foto del prodotto": a copy in the private bucket, so that the post keeps it if the product changes. */
export async function addProductPhotoFor(ctx: ServiceCtx, postId: string, productId: string): Promise<ActionResult<{ id: string }>> {
  const can0 = await writable(ctx)
  if (!can0.ok) return can0
  if (!uuid.safeParse(productId).success) return fail('Prodotto non trovato', 'not_found')
  const [p] = await withUserDb(ctx.userId, tx =>
    tx
      .select({ name: catalogItems.name, imagePath: catalogItems.imagePath })
      .from(catalogItems)
      .where(and(eq(catalogItems.accountId, ctx.accountId), eq(catalogItems.id, productId))),
  )
  if (!p?.imagePath || !p.imagePath.startsWith(`${ctx.accountId}/`)) return fail('Il prodotto non ha una foto', 'invalid')
  const products = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).storage.from('product-images')
  const { data: blob, error } = await products.download(p.imagePath)
  if (error || !blob) return fail('La foto del prodotto non si apre in questo momento', 'invalid')
  const type = blob.type.split(';')[0] || 'image/jpeg'
  const existing = await mediaOf(ctx, postId)
  if (!existing) return fail('Post non trovato', 'not_found')
  const problem = mediaProblem({ type, size: blob.size }, existing)
  if (problem) return fail(problem, 'invalid')
  const room = await storageRoom(ctx.accountId, blob.size)
  if (!room.ok) return room
  const path = `${ctx.accountId}/${postId}-${randomUUID()}.${EXT[type] ?? 'jpg'}`
  const up = await storage().upload(path, blob, { contentType: type, upsert: false })
  if (up.error) return fail('Non è stato possibile copiare la foto. Riprova.', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const [row] = await tx
      .insert(socialPostMedia)
      .values({
        accountId: ctx.accountId,
        postId,
        name: `${p.name.slice(0, 180)}.${EXT[type] ?? 'jpg'}`,
        path,
        contentType: type,
        size: blob.size,
        position: Math.max(-1, ...existing.map(m => m.position)) + 1,
        uploadedBy: ctx.userId,
      })
      .returning({ id: socialPostMedia.id })
    return ok({ id: row.id })
  })
}

export async function deleteMediaFor(ctx: ServiceCtx, mediaId: string): Promise<ActionResult<null>> {
  const can0 = await writable(ctx)
  if (!can0.ok) return can0
  if (!uuid.safeParse(mediaId).success) return fail('File non trovato', 'not_found')
  const [m] = await withUserDb(ctx.userId, tx =>
    tx
      .delete(socialPostMedia)
      .where(and(eq(socialPostMedia.accountId, ctx.accountId), eq(socialPostMedia.id, mediaId)))
      .returning({ path: socialPostMedia.path }),
  )
  if (!m) return fail('File non trovato', 'not_found')
  await storage().remove([m.path])
  return ok(null)
}

/** "Sposta prima": the order of the photos (the first is the cover). */
export async function moveMediaFor(ctx: ServiceCtx, postId: string, order: string[]): Promise<ActionResult<null>> {
  const can0 = await writable(ctx)
  if (!can0.ok) return can0
  if (!order.every(id => uuid.safeParse(id).success) || order.length > 20) return fail('Ordine non valido', 'invalid')
  await withUserDb(ctx.userId, async tx => {
    for (const [i, id] of order.entries())
      await tx
        .update(socialPostMedia)
        .set({ position: i })
        .where(and(eq(socialPostMedia.accountId, ctx.accountId), eq(socialPostMedia.postId, postId), eq(socialPostMedia.id, id)))
  })
  return ok(null)
}

/** Links to download the photos of a post ("Scarica tutte"), valid 5 minutes. */
export async function downloadLinksFor(ctx: ServiceCtx, postId: string): Promise<ActionResult<{ name: string; url: string }[]>> {
  const denied = requirePermission(ctx, 'social', 'view')
  if (denied) return denied
  if (!uuid.safeParse(postId).success) return fail('Post non trovato', 'not_found')
  const media = await withUserDb(ctx.userId, tx =>
    tx
      .select({ name: socialPostMedia.name, path: socialPostMedia.path })
      .from(socialPostMedia)
      .where(and(eq(socialPostMedia.accountId, ctx.accountId), eq(socialPostMedia.postId, postId)))
      .orderBy(asc(socialPostMedia.position)),
  )
  const own = media.filter(m => m.path.startsWith(`${ctx.accountId}/`))
  const urls = await signedUrls(
    own.map(m => m.path),
    true,
  )
  return ok(own.map(m => ({ name: m.name, url: urls.get(m.path) ?? '' })).filter(x => x.url))
}

// --- The business, for the personal-data check ---------------------------------------------------------------------

export async function businessContacts(tx: Tx, accountId: string): Promise<{ name: string; emails: string[]; phones: string[] }> {
  const [a] = await tx.select({ name: accounts.name, business: accounts.business }).from(accounts).where(eq(accounts.id, accountId))
  const [e] = await tx.select({ reply: emailSettings.replyTo }).from(emailSettings).where(eq(emailSettings.accountId, accountId))
  const emails = [a?.business?.email, e?.reply].filter((x): x is string => !!x)
  const phones = [a?.business?.phone].filter((x): x is string => !!x)
  return { name: a?.name ?? '', emails, phones }
}

// --- "Da pubblicare" and the home page ------------------------------------------------------------------------------

/** The posts whose time has come: mine first. */
export async function duePosts(tx: Tx, accountId: string, userId: string, now = new Date()): Promise<PostRow[]> {
  const rows = await listPosts(tx, accountId, { state: 'due', limit: 200 }, now)
  return rows.sort((a, b) => Number(b.ownerUserId === userId) - Number(a.ownerUserId === userId) || +a.scheduledAt! - +b.scheduledAt!)
}

/** "Post rimasti indietro": to publish for more than 2 days. */
export async function latePosts(tx: Tx, accountId: string, now = new Date()): Promise<PostRow[]> {
  return (await listPosts(tx, accountId, { state: 'due', limit: 200 }, now)).filter(p => p.late)
}

// --- Visits of the landing pages from a post (Task 5) --------------------------------------------------------------

/**
 * Called by the visit of a landing page with utm_content=<post>: counted on the post when the post is of the same
 * account and goes to that page or links to it. No personal data.
 */
export async function recordPostVisit(pageId: string, postId: string, channel: SocialChannel, now = new Date()): Promise<boolean> {
  if (!uuid.safeParse(postId).success || !uuid.safeParse(pageId).success) return false
  const [page] = await adminDb
    .select({ accountId: landingPages.accountId })
    .from(landingPages)
    .where(and(eq(landingPages.id, pageId), eq(landingPages.status, 'published')))
  if (!page) return false
  const accountId = page.accountId
  return withSiteDb(accountId, async tx => {
    const [p] = await tx
      .select({ id: socialPosts.id })
      .from(socialPosts)
      .where(and(eq(socialPosts.accountId, accountId), eq(socialPosts.id, postId)))
    if (!p) return false
    await tx
      .insert(socialPostVisits)
      .values({ accountId, postId, day: romeDay(now), channel, visits: 1 })
      .onConflictDoUpdate({
        target: [socialPostVisits.postId, socialPostVisits.day, socialPostVisits.channel],
        set: { visits: sql`${socialPostVisits.visits} + 1` },
      })
    return true
  })
}

export async function postVisits(tx: Tx, accountId: string, postId: string): Promise<{ total: number; byChannel: Partial<Record<SocialChannel, number>> }> {
  const rows = await tx
    .select({ channel: socialPostVisits.channel, n: sql<number>`sum(${socialPostVisits.visits})::int` })
    .from(socialPostVisits)
    .where(and(eq(socialPostVisits.accountId, accountId), eq(socialPostVisits.postId, postId)))
    .groupBy(socialPostVisits.channel)
  return { total: rows.reduce((s, r) => s + r.n, 0), byChannel: Object.fromEntries(rows.map(r => [r.channel, r.n])) }
}
