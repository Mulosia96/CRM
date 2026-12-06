import 'server-only'
import { withUserDb } from '@/db/client'
import { recordAudit } from '@/features/audit/record'
import { toXlsxSheets } from '@/features/export/xlsx'
import { requirePermission } from '@/features/members/permissions'
import { listMembers } from '@/features/members/service'
import { addDays, romeLocalToUtc, utcToRomeLocal } from '@/lib/rome-time'
import { ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import type { SocialFilters } from './calendar'
import { channelLabel, STATE_LABEL } from './channels'
import { listPosts } from './service'
import { and, eq, inArray } from 'drizzle-orm'
import { socialPosts } from '@/db/schema'

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

/** The posts of the list as an Excel file, with the same filters as the page (tappa 16, Task 2). Recorded in the log. */
export async function exportPostsFor(ctx: ServiceCtx, f: SocialFilters): Promise<ActionResult<{ bytes: Uint8Array; filename: string; contentType: string }>> {
  const denied = requirePermission(ctx, 'social', 'export')
  if (denied) return denied
  const members = await listMembers(ctx)
  const email = new Map(members.map(m => [m.userId, m.email]))
  return withUserDb(ctx.userId, async tx => {
    const rows = await listPosts(tx, ctx.accountId, {
      from: f.from ? romeLocalToUtc(`${f.from}T00:00`) : undefined,
      to: f.to ? romeLocalToUtc(`${addDays(f.to, 1)}T00:00`) : undefined,
      channel: f.channel ?? undefined,
      state: f.state ?? undefined,
      ownerUserId: f.ownerUserId ?? undefined,
      q: f.q ?? undefined,
      limit: 5000,
    })
    const extra = rows.length
      ? await tx
          .select({ id: socialPosts.id, publishedUrls: socialPosts.publishedUrls, stats: socialPosts.stats })
          .from(socialPosts)
          .where(
            and(
              eq(socialPosts.accountId, ctx.accountId),
              inArray(
                socialPosts.id,
                rows.map(r => r.id),
              ),
            ),
          )
      : []
    const more = new Map(extra.map(e => [e.id, e]))
    const full = rows.map(r => ({ ...r, publishedUrls: more.get(r.id)?.publishedUrls ?? {}, stats: more.get(r.id)?.stats ?? {} }))
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'export',
      details: { object: 'social_posts', format: 'xlsx', rows: rows.length },
    })
    const when = (d: Date | null) => (d ? new Date(utcToRomeLocal(d).replace('T', ' ') + ':00') : null)
    const bytes = await toXlsxSheets([
      {
        name: 'Post',
        headers: [
          'Post',
          'Canali',
          'Quando',
          'Stato',
          'Responsabile',
          'Testo',
          'Pubblicato il',
          'Link del post',
          'Persone raggiunte',
          'Mi piace',
          'Commenti',
          'Condivisioni',
        ],
        rows: full.map(p => [
          p.title,
          p.channels.map(channelLabel).join(', '),
          when(p.scheduledAt),
          p.late ? 'In ritardo' : STATE_LABEL[p.state],
          (p.ownerUserId && email.get(p.ownerUserId)) || null,
          p.body,
          when(p.publishedAt),
          Object.values(p.publishedUrls).join(' ') || null,
          p.stats.reach ?? null,
          p.stats.likes ?? null,
          p.stats.comments ?? null,
          p.stats.shares ?? null,
        ]),
      },
    ])
    return ok({ bytes, filename: `post-social-${new Date().toISOString().slice(0, 10)}.xlsx`, contentType: XLSX })
  })
}
