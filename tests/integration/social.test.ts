import { beforeEach, describe, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withMailDb, withUserDb } from '@/db/client'
import { emailMessages, landingPages, notifications, socialPostMedia, socialPosts, subscriptions, tasks, userPreferences } from '@/db/schema'
import { createPageFor } from '@/features/landing/service'
import { runReport } from '@/features/reports/run'
import { grantFor } from '@/features/members/permissions'
import {
  backToDraftFor,
  confirmMediaFor,
  createPostFor,
  deleteMediaFor,
  deletePostFor,
  downloadLinksFor,
  getPost,
  latePosts,
  listPosts,
  markPublishedFor,
  movePostFor,
  postsOf,
  postVisits,
  prepareMediaUploadFor,
  recordPostVisit,
  saveStatsFor,
  skipPostFor,
  updatePostFor,
  type PostInput,
} from '@/features/social/service'
import { remindDuePosts } from '@/features/social/worker'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createClient } from '@supabase/supabase-js'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

// Tappa 16: the posts, their limits, the private files, the reminder once only and the visits from a post.

let owner: ServiceCtx
let accountId: string
const input = (over: Partial<PostInput> = {}): PostInput => ({
  title: 'Black Friday',
  channels: ['facebook', 'instagram'],
  body: 'Sconti su tutto! #blackfriday',
  status: 'scheduled',
  scheduledAt: '2027-11-26T10:00',
  ...over,
})
async function made(over: Partial<PostInput> = {}, ctx = owner) {
  const r = await createPostFor(ctx, input(over))
  if (!r.ok) throw new Error(r.error)
  return r.data.id
}
const bucket = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } }).storage.from('social-media')
const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex')

async function upload(ctx: ServiceCtx, postId: string, name = 'foto.png', type = 'image/png') {
  const prep = await prepareMediaUploadFor(ctx, postId, { name, type, size: png.length, width: 1080, height: 1350 })
  if (!prep.ok) return prep
  const up = await bucket().uploadToSignedUrl(prep.data.path, prep.data.token, new Blob([png], { type }), { contentType: type })
  expect(up.error).toBeNull()
  return confirmMediaFor(ctx, postId, prep.data.path, { name, type, size: png.length, width: 1080, height: 1350 })
}

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  accountId = (await createTestAccount(u.userId, 'Officina Melis')).accountId
  owner = { userId: u.userId, accountId, role: grantFor('titolare') }
})

describe('a post', () => {
  test('saved with Rome time, listed in the month, the owner is who wrote it', async () => {
    const id = await made({ channelTexts: { instagram: 'Solo per Instagram', facebook: 'Sconti su tutto! #blackfriday' } })
    const p = await withUserDb(owner.userId, tx => getPost(tx, accountId, id, new Date('2027-11-01T00:00:00Z')))
    expect(p).toMatchObject({ state: 'scheduled', ownerUserId: owner.userId, channelTexts: { instagram: 'Solo per Instagram' } })
    expect(p!.scheduledAt!.toISOString()).toBe('2027-11-26T09:00:00.000Z')
    const rows = await withUserDb(owner.userId, tx =>
      listPosts(tx, accountId, { from: new Date('2027-11-01T00:00:00Z'), to: new Date('2027-12-01T00:00:00Z'), channel: 'instagram' }),
    )
    expect(rows.map(r => r.id)).toEqual([id])
    expect(await withUserDb(owner.userId, tx => listPosts(tx, accountId, { channel: 'linkedin' }))).toEqual([])
  })

  test('a scheduled post needs a time; drafts do not', async () => {
    expect(await createPostFor(owner, input({ scheduledAt: null }))).toMatchObject({ ok: false, error: expect.stringContaining('giorno') })
    expect((await createPostFor(owner, input({ status: 'draft', scheduledAt: null }))).ok).toBe(true)
    expect(await createPostFor(owner, input({ channels: [] }))).toMatchObject({ ok: false, error: expect.stringContaining('canale') })
  })

  test('move with undo, publish with links, numbers by hand, skip, back to draft', async () => {
    const id = await made()
    const moved = await movePostFor(owner, id, '2027-11-24')
    expect(moved).toEqual({ ok: true, data: { before: '2027-11-26T10:00' } })
    let p = await withUserDb(owner.userId, tx => getPost(tx, accountId, id))
    expect(p!.scheduledAt!.toISOString()).toBe('2027-11-24T09:00:00.000Z')
    await movePostFor(owner, id, moved.ok ? moved.data.before! : '')
    expect(await saveStatsFor(owner, id, { likes: 3 })).toMatchObject({ ok: false })
    expect(await markPublishedFor(owner, id, { urls: { facebook: 'facebook.com/x' } })).toMatchObject({ ok: false, error: expect.stringContaining('https') })
    expect(await markPublishedFor(owner, id, { urls: { facebook: 'https://facebook.com/x' } })).toEqual({ ok: true, data: null })
    expect(await saveStatsFor(owner, id, { likes: 12, reach: 340 })).toEqual({ ok: true, data: null })
    p = await withUserDb(owner.userId, tx => getPost(tx, accountId, id))
    expect(p).toMatchObject({ state: 'published', publishedUrls: { facebook: 'https://facebook.com/x' }, stats: { likes: 12, reach: 340 } })
    expect(await movePostFor(owner, id, '2027-11-20')).toMatchObject({ ok: false })
    await backToDraftFor(owner, id)
    const again = await made()
    expect(await skipPostFor(owner, again, 'Pioggia')).toEqual({ ok: true, data: null })
    const rows = await withUserDb(owner.userId, tx => listPosts(tx, accountId))
    expect(rows.map(r => r.state).sort()).toEqual(['draft', 'skipped'])
  })

  test('the collaborator writes drafts only; marketing deletes only its own posts', async () => {
    const c = await createTestUser()
    await memberWithRole(accountId, c.userId, 'collaboratore')
    const collab = { userId: c.userId, accountId, role: grantFor('collaboratore') }
    expect(await createPostFor(collab, input())).toMatchObject({ ok: false, code: 'forbidden' })
    const draft = await made({ status: 'draft' }, collab)
    expect(await updatePostFor(collab, draft, input({ status: 'scheduled' }))).toMatchObject({ ok: false, code: 'forbidden' })
    expect(await markPublishedFor(collab, draft)).toMatchObject({ ok: false, code: 'forbidden' })
    const m = await createTestUser()
    await memberWithRole(accountId, m.userId, 'marketing')
    const marketing = { userId: m.userId, accountId, role: grantFor('marketing') }
    expect(await deletePostFor(marketing, draft)).toMatchObject({ ok: false, error: expect.stringContaining('solo i post scritti da te') })
    const own = await made({}, marketing)
    expect(await deletePostFor(marketing, own)).toEqual({ ok: true, data: null })
    expect(await deletePostFor(collab, draft)).toEqual({ ok: true, data: null })
    // The till sees nothing, also in the database.
    const t = await createTestUser()
    await memberWithRole(accountId, t.userId, 'cassa')
    await made()
    expect(await withUserDb(t.userId, tx => tx.select().from(socialPosts))).toEqual([])
  })

  test('the plan (choice 7A): Base 30 posts scheduled a month, drafts and Pro without limit', async () => {
    await adminDb.update(subscriptions).set({ planKey: 'base', status: 'active' }).where(eq(subscriptions.accountId, accountId))
    await adminDb
      .insert(socialPosts)
      .values(
        Array.from({ length: 30 }, (_, i) => ({
          accountId,
          title: `P${i}`,
          channels: ['facebook' as const],
          status: 'scheduled' as const,
          scheduledAt: new Date('2027-11-10T10:00:00Z'),
        })),
      )
    expect(await createPostFor(owner, input())).toMatchObject({ ok: false, code: 'limit_reached', error: expect.stringContaining('30 post al mese') })
    expect((await createPostFor(owner, input({ scheduledAt: '2027-12-01T10:00' }))).ok).toBe(true)
    const draft = await made({ status: 'draft' })
    expect(await updatePostFor(owner, draft, input())).toMatchObject({ ok: false, code: 'limit_reached' })
    await adminDb.update(subscriptions).set({ planKey: 'pro' }).where(eq(subscriptions.accountId, accountId))
    expect((await createPostFor(owner, input())).ok).toBe(true)
  })

  test('read only: nothing changes', async () => {
    const id = await made()
    await adminDb
      .update(subscriptions)
      .set({ status: 'read_only', trialEndsAt: new Date(Date.now() - 1000) })
      .where(eq(subscriptions.accountId, accountId))
    expect(await createPostFor(owner, input())).toMatchObject({ ok: false, error: expect.stringContaining('sola lettura') })
    expect(await markPublishedFor(owner, id)).toMatchObject({ ok: false, error: expect.stringContaining('sola lettura') })
  })
})

describe('photos and videos', () => {
  test('private, under the account, signed links, removed with the post', async () => {
    const id = await made()
    const up = await upload(owner, id)
    expect(up).toMatchObject({ ok: true })
    const p = await withUserDb(owner.userId, tx => getPost(tx, accountId, id))
    expect(p!.media).toEqual([expect.objectContaining({ contentType: 'image/png', width: 1080, height: 1350, url: expect.stringContaining('token=') })])
    const [row] = await adminDb.select().from(socialPostMedia).where(eq(socialPostMedia.postId, id))
    expect(row.path.startsWith(`${accountId}/${id}-`)).toBe(true)
    // Not public: the public address does not open it.
    const pub = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/social-media/${row.path}`)
    expect(pub.ok).toBe(false)
    const links = await downloadLinksFor(owner, id)
    expect(links).toMatchObject({ ok: true, data: [{ name: 'foto.png', url: expect.stringContaining('download') }] })
    // Another business does not see it.
    const other = await createTestUser()
    const otherAcc = (await createTestAccount(other.userId, 'Altra')).accountId
    const stranger = { userId: other.userId, accountId: otherAcc, role: grantFor('titolare') }
    expect(await downloadLinksFor(stranger, id)).toEqual({ ok: true, data: [] })
    expect(await confirmMediaFor(stranger, id, row.path, { name: 'x.png', type: 'image/png', size: 10 })).toMatchObject({ ok: false })
    await deletePostFor(owner, id)
    const { data } = await bucket().list(accountId)
    expect(data?.filter(f => f.name.startsWith(id))).toEqual([])
  })

  test('a video with photos is refused; a file that never arrived is not saved; the storage limit of Base', async () => {
    const id = await made()
    await upload(owner, id)
    expect(await prepareMediaUploadFor(owner, id, { name: 'v.mp4', type: 'video/mp4', size: 1000 })).toMatchObject({
      ok: false,
      error: expect.stringContaining('o un video o delle foto'),
    })
    const prep = await prepareMediaUploadFor(owner, id, { name: 'b.png', type: 'image/png', size: 100 })
    expect(await confirmMediaFor(owner, id, prep.ok ? prep.data.path : '', { name: 'b.png', type: 'image/png', size: 100 })).toMatchObject({
      ok: false,
      error: expect.stringContaining('non è arrivato'),
    })
    await adminDb.update(subscriptions).set({ planKey: 'base', status: 'active' }).where(eq(subscriptions.accountId, accountId))
    expect(await prepareMediaUploadFor(owner, id, { name: 'c.png', type: 'image/png', size: 9 * 1024 * 1024 })).toMatchObject({ ok: true })
    const big = await made({ title: 'Video' })
    await adminDb
      .insert(socialPostMedia)
      .values(
        Array.from({ length: 11 }, (_, i) => ({
          accountId,
          postId: big,
          name: `v${i}.mp4`,
          path: `${accountId}/finto-${i}.mp4`,
          contentType: 'video/mp4',
          size: 100 * 1024 * 1024,
        })),
      )
    expect(await prepareMediaUploadFor(owner, id, { name: 'c.png', type: 'image/png', size: 1000 })).toMatchObject({ ok: false, code: 'limit_reached' })
    const [m] = await adminDb
      .select({ id: socialPostMedia.id })
      .from(socialPostMedia)
      .where(and(eq(socialPostMedia.postId, id), eq(socialPostMedia.contentType, 'image/png')))
    expect(await deleteMediaFor(owner, m.id)).toEqual({ ok: true, data: null })
  })
})

describe('the reminder', () => {
  test('at the time of the post: one task, one notice and the email, once only also if the worker starts again', async () => {
    const id = await made({ scheduledAt: '2027-11-26T10:00' })
    expect(await remindDuePosts(new Date('2027-11-26T08:59:00Z'))).toBe(0)
    expect(await remindDuePosts(new Date('2027-11-26T09:00:00Z'))).toBe(1)
    expect(await remindDuePosts(new Date('2027-11-26T09:05:00Z'))).toBe(0)
    const t = await adminDb.select().from(tasks).where(eq(tasks.accountId, accountId))
    expect(t).toEqual([
      expect.objectContaining({ title: 'Pubblica il post: Black Friday', assignedUserId: owner.userId, dueOn: '2027-11-26', dueTime: '10:00' }),
    ])
    const n = await adminDb.select().from(notifications).where(eq(notifications.accountId, accountId))
    expect(n).toEqual([expect.objectContaining({ title: 'Post da pubblicare', href: `/social/da-pubblicare?post=${id}` })])
    const mails = await adminDb.select().from(emailMessages).where(eq(emailMessages.accountId, accountId))
    expect(mails).toHaveLength(1)
    expect(mails[0].subject).toContain('Da pubblicare alle 10:00: Black Friday')
    expect(JSON.stringify(mails[0].body)).toContain('Sconti su tutto!')
    // Moved to another time: a new reminder.
    await movePostFor(owner, id, '2027-11-27')
    expect(await remindDuePosts(new Date('2027-11-27T09:01:00Z'))).toBe(1)
  })

  test('who switched off the email gets the notice only; a published post is not reminded; late after 2 days', async () => {
    await adminDb.insert(userPreferences).values({ userId: owner.userId, socialEmail: false })
    const a = await made({ scheduledAt: '2027-11-26T10:00' })
    const b = await made({ scheduledAt: '2027-11-26T11:00' })
    await markPublishedFor(owner, b)
    expect(await remindDuePosts(new Date('2027-11-26T12:00:00Z'))).toBe(1)
    expect(await adminDb.select().from(emailMessages).where(eq(emailMessages.accountId, accountId))).toHaveLength(0)
    const late = await withUserDb(owner.userId, tx => latePosts(tx, accountId, new Date('2027-11-28T12:00:00Z')))
    expect(late.map(p => p.id)).toEqual([a])
  })
})

describe('links and visits', () => {
  test('a post of a landing page counts the visits from its link; another account is not counted', async () => {
    const page = await createPageFor(owner, { name: 'Black Friday', template: 'contatti' })
    if (!page.ok) throw new Error(page.error)
    await adminDb.update(landingPages).set({ status: 'published' }).where(eq(landingPages.id, page.data.id))
    const id = await made({ landingPageId: page.data.id, link: 'https://ignorato.it' })
    const p = await withUserDb(owner.userId, tx => getPost(tx, accountId, id))
    expect(p).toMatchObject({ link: null, landingPageId: page.data.id })
    expect(await recordPostVisit(page.data.id, id, 'instagram')).toBe(true)
    expect(await recordPostVisit(page.data.id, id, 'instagram')).toBe(true)
    expect(await recordPostVisit(page.data.id, id, 'facebook')).toBe(true)
    expect(await withUserDb(owner.userId, tx => postVisits(tx, accountId, id))).toEqual({ total: 3, byChannel: { instagram: 2, facebook: 1 } })
    expect(await withUserDb(owner.userId, tx => postsOf(tx, accountId, { landingPageId: page.data.id }))).toHaveLength(1)
    // A post of another business, with the id of this page: not counted.
    const other = await createTestUser()
    const otherAcc = (await createTestAccount(other.userId, 'Altra')).accountId
    const [foreign] = await adminDb
      .insert(socialPosts)
      .values({ accountId: otherAcc, title: 'X', channels: ['facebook'] })
      .returning({ id: socialPosts.id })
    expect(await recordPostVisit(page.data.id, foreign.id, 'facebook')).toBe(false)
  })

  test('the Social source of the reports: posts by channel and state, on time, visits, numbers by hand once per post', async () => {
    const page = await createPageFor(owner, { name: 'Saldi', template: 'contatti' })
    if (!page.ok) throw new Error(page.error)
    await adminDb.update(landingPages).set({ status: 'published' }).where(eq(landingPages.id, page.data.id))
    const id = await made({ channels: ['instagram', 'facebook'], landingPageId: page.data.id })
    const [{ scheduledAt }] = await adminDb.select({ scheduledAt: socialPosts.scheduledAt }).from(socialPosts).where(eq(socialPosts.id, id))
    await adminDb
      .update(socialPosts)
      .set({ status: 'published', publishedAt: new Date(scheduledAt!.getTime() + 3600_000), stats: { reach: 500, likes: 40 } })
      .where(eq(socialPosts.id, id))
    await made({ channels: ['linkedin'], status: 'draft' })
    await recordPostVisit(page.data.id, id, 'instagram')
    await recordPostVisit(page.data.id, id, 'instagram')
    await recordPostVisit(page.data.id, id, 'facebook')
    const run = (input: object) =>
      withUserDb(owner.userId, tx =>
        runReport(tx, accountId, { source: 'social', period: { preset: 'tutto' }, chart: { type: 'number' }, split: [], ...input }, { role: owner.role }),
      )
    expect((await run({ measure: { ready: 'posts' } })).rows[0].value).toBe(2)
    expect((await run({ measure: { ready: 'published' } })).rows[0].value).toBe(1)
    expect((await run({ measure: { ready: 'on_time_rate' } })).rows[0].value).toBe(100)
    expect((await run({ measure: { ready: 'visits' } })).rows[0].value).toBe(3)
    expect((await run({ measure: { ready: 'reach' } })).rows[0].value).toBe(500)
    expect((await run({ measure: { ready: 'likes' } })).rows[0].value).toBe(40)
    const byChannel = await run({ measure: { ready: 'visits' }, split: [{ field: 'channel' }], chart: { type: 'bar' } })
    expect(Object.fromEntries(byChannel.rows.map(r => [r.keys[0], r.value]))).toMatchObject({ instagram: 2, facebook: 1 })
    const byState = await run({ measure: { op: 'count' }, split: [{ field: 'state' }], chart: { type: 'bar' } })
    expect(Object.fromEntries(byState.rows.map(r => [r.keys[0], r.value]))).toEqual({ published: 2, draft: 1 })
    // The cash desk does not see the social.
    await expect(
      withUserDb(owner.userId, tx =>
        runReport(tx, accountId, { source: 'social', measure: { op: 'count' }, split: [], chart: { type: 'number' } }, { role: grantFor('cassa') }),
      ),
    ).rejects.toThrow()
  })

  test('the mail role sees only the posts of its account', async () => {
    await made()
    const other = await createTestUser()
    const otherAcc = (await createTestAccount(other.userId, 'Altra')).accountId
    expect(
      await withMailDb(otherAcc, tx =>
        tx
          .select()
          .from(socialPosts)
          .where(and(eq(socialPosts.accountId, accountId))),
      ),
    ).toEqual([])
  })
})
