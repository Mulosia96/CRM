import 'server-only'
import { and, eq, isNull, lte, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withMailDb } from '@/db/client'
import { emailMessages, notifications, socialPostMedia, socialPosts, tasks, type SocialChannel } from '@/db/schema'
import type { EmailContent } from '@/features/email/blocks'
import { mailBaseUrl } from '@/features/email/tokens'
import { can } from '@/features/members/permissions'
import { membersOf, type Member } from '@/features/notifications/service'
import { romeDay, utcToRomeLocal } from '@/lib/rome-time'
import { channelLabel, textFor } from './channels'

// The reminder of a post (tappa 16, Task 3, choice 4A): at the time of the post the worker makes a task for the owner,
// a notice and, for who wants it, an email with the text ready to copy. Once per post (reminded_at is claimed with an
// update … returning), also when the worker starts again. Moving the post to another time makes a new reminder.

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

type Claimed = {
  id: string
  title: string
  channels: SocialChannel[]
  body: string
  channelTexts: Partial<Record<SocialChannel, string>>
  scheduledAt: Date | null
  ownerUserId: string | null
  createdBy: string | null
}

export function socialReminderEmail(opts: { business: string; post: Claimed; photos: number; video: boolean; url: string }): EmailContent {
  const { post } = opts
  const time = post.scheduledAt ? utcToRomeLocal(post.scheduledAt).slice(11) : ''
  const texts = post.channels.map(c => ({ c, t: textFor(c, post.body, post.channelTexts) }))
  const same = texts.every(x => x.t === texts[0]?.t)
  const parts = same ? [{ label: post.channels.map(channelLabel).join(', '), t: texts[0]?.t ?? '' }] : texts.map(x => ({ label: channelLabel(x.c), t: x.t }))
  const files = opts.video ? 'un video' : opts.photos === 1 ? '1 foto' : opts.photos > 1 ? `${opts.photos} foto` : ''
  return {
    subject: `Da pubblicare alle ${time}: ${post.title} – ${opts.business}`,
    blocks: [
      { id: 'title', type: 'heading', text: `Da pubblicare: ${post.title}`, align: 'left' },
      ...parts.map((p, i) => ({
        id: `text-${i}`,
        type: 'text' as const,
        html: `<p><strong>${esc(p.label)}</strong></p><p>${esc(p.t).replace(/\n/g, '<br>')}</p>`,
        align: 'left' as const,
      })),
      ...(files
        ? [{ id: 'files', type: 'text' as const, html: `<p>Con ${files}: le scarichi dalla pagina “Da pubblicare”.</p>`, align: 'left' as const }]
        : []),
      { id: 'go', type: 'button', label: 'Apri e segna pubblicato', href: opts.url, align: 'left' },
      {
        id: 'why',
        type: 'text',
        html: '<p>Ricevi questa email perché sei il responsabile di questo post nel CRM. La puoi spegnere dalla pagina “Da pubblicare”.</p>',
        align: 'left',
      },
    ],
  }
}

/** Who gets the reminder: the owner (or who wrote it) if still in the team and able to see the posts; otherwise who can publish. */
export function reminderRecipients(members: Member[], p: { ownerUserId: string | null; createdBy: string | null }): Member[] {
  const who = members.find(m => m.userId === (p.ownerUserId ?? p.createdBy) && can(m.role, 'social', 'view'))
  if (who) return [who]
  return members.filter(m => can(m.role, 'social', 'send'))
}

export async function remindDuePosts(now: Date): Promise<number> {
  const list = (await adminDb.execute<{ account_id: string; name: string }>(sql`
    select distinct p.account_id, a.name from social_posts p join accounts a on a.id = p.account_id
    where p.status = 'scheduled' and p.reminded_at is null and p.scheduled_at <= ${now.toISOString()}::timestamptz
      and public.account_writable(p.account_id)`)) as unknown as { account_id: string; name: string }[]
  let sent = 0
  for (const a of list) {
    const claimed: (Claimed & { photos: number; video: boolean })[] = await withMailDb(a.account_id, async tx => {
      const rows = await tx
        .update(socialPosts)
        .set({ remindedAt: now })
        .where(
          and(eq(socialPosts.accountId, a.account_id), eq(socialPosts.status, 'scheduled'), isNull(socialPosts.remindedAt), lte(socialPosts.scheduledAt, now)),
        )
        .returning({
          id: socialPosts.id,
          title: socialPosts.title,
          channels: socialPosts.channels,
          body: socialPosts.body,
          channelTexts: socialPosts.channelTexts,
          scheduledAt: socialPosts.scheduledAt,
          ownerUserId: socialPosts.ownerUserId,
          createdBy: socialPosts.createdBy,
        })
      const out = []
      for (const r of rows) {
        const media = await tx.select({ type: socialPostMedia.contentType }).from(socialPostMedia).where(eq(socialPostMedia.postId, r.id))
        out.push({ ...r, photos: media.filter(m => m.type.startsWith('image/')).length, video: media.some(m => m.type === 'video/mp4') })
      }
      return out
    })
    if (claimed.length === 0) continue
    const members = await membersOf(a.account_id)
    const wantsEmail = await emailWanted(members.map(m => m.userId))
    const today = romeDay(now)
    const base = mailBaseUrl()
    await withMailDb(a.account_id, async tx => {
      for (const p of claimed) {
        const href = `/social/da-pubblicare?post=${p.id}`
        const to = reminderRecipients(members, p)
        const owner = to.length === 1 ? to[0].userId : null
        await tx.insert(tasks).values({
          accountId: a.account_id,
          title: `Pubblica il post: ${p.title}`.slice(0, 200),
          description: `Su ${p.channels.map(channelLabel).join(', ')}.\n\nApri il post: ${base}${href}`,
          dueOn: today,
          dueTime: p.scheduledAt ? utcToRomeLocal(p.scheduledAt).slice(11) : null,
          priority: 'normal',
          assignedUserId: owner,
          // Notified here, with the post: the daily notice of the tasks does not repeat it.
          dueNotifiedOn: today,
        })
        for (const m of to) {
          await tx.insert(notifications).values({ accountId: a.account_id, userId: m.userId, title: 'Post da pubblicare', body: p.title, href })
          if (!wantsEmail.has(m.userId) || !m.email) continue
          const content = socialReminderEmail({ business: a.name, post: p, photos: p.photos, video: p.video, url: `${base}${href}` })
          await tx.insert(emailMessages).values({ accountId: a.account_id, toEmail: m.email, kind: 'system', subject: content.subject, body: content })
        }
        sent++
      }
    })
  }
  return sent
}

async function emailWanted(userIds: string[]): Promise<Set<string>> {
  if (userIds.length === 0) return new Set()
  const rows = (await adminDb.execute<{ user_id: string; on: boolean }>(sql`
    select u.id as user_id, coalesce(p.social_email, true) as on from auth.users u left join user_preferences p on p.user_id = u.id
    where u.id in (${sql.join(
      userIds.map(id => sql`${id}::uuid`),
      sql`, `,
    )})`)) as unknown as { user_id: string; on: boolean }[]
  return new Set(rows.filter(r => r.on).map(r => r.user_id))
}
