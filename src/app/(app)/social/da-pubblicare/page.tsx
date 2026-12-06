import Link from 'next/link'
import { ExternalLink } from 'lucide-react'
import { EmptyState } from '@/components/layout/empty-state'
import { PageHeader } from '@/components/layout/page-header'
import { ChannelBadges, PostStateBadge } from '@/components/social/channel-badge'
import { CopyButton, DownloadAll, PublishButtons } from '@/components/social/post-actions'
import { SocialEmailSwitch } from '@/components/social/social-email-switch'
import { withUserDb } from '@/db/client'
import { can } from '@/features/members/permissions'
import { listMembers } from '@/features/members/service'
import { getPreferences } from '@/features/preferences/service'
import { CHANNELS, channelLabel, isVideo, linkWithUtm, textFor } from '@/features/social/channels'
import { duePosts, getPost, postLink } from '@/features/social/service'
import { getAppContext } from '@/lib/context'
import { formatDateTime } from '@/lib/format'
import { guard } from '@/lib/guard'
import { cn } from '@/lib/utils'

export const metadata = { title: 'Da pubblicare' }

/**
 * "Da pubblicare" (tappa 16, Task 3), made for the phone: for each post whose time has come, the text of each channel
 * with "Copia", the photos with "Scarica tutte", the app of the channel, then "Segna pubblicato" or "Salta".
 */
export default async function DuePostsPage({ searchParams }: PageProps<'/social/da-pubblicare'>) {
  const ctx = await getAppContext()
  guard(ctx, 'social')
  const sp = await searchParams
  const focus = typeof sp.post === 'string' ? sp.post : null
  const { posts, prefs } = await withUserDb(ctx.userId, async tx => {
    const rows = await duePosts(tx, ctx.account.id, ctx.userId)
    const ordered = focus ? [...rows.filter(r => r.id === focus), ...rows.filter(r => r.id !== focus)] : rows
    return {
      posts: (await Promise.all(ordered.slice(0, 20).map(r => getPost(tx, ctx.account.id, r.id)))).filter(p => p !== null),
      prefs: await getPreferences(tx, ctx.userId),
    }
  })
  const members = await listMembers({ userId: ctx.userId, accountId: ctx.account.id, role: ctx.role })
  const email = new Map(members.map(m => [m.userId, m.email]))
  const canSend = can(ctx.role, 'social', 'send')

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/social', label: 'Social' }}
        help="/guida/social"
        title="Da pubblicare"
        description="I post di cui è arrivata l’ora. Copia il testo, scarica le foto, pubblica dall’app del canale e poi segnalo qui."
      />
      {posts.length === 0 ? (
        <EmptyState
          title="Niente da pubblicare adesso"
          text="Quando arriva l’ora di un post programmato lo trovi qui, e chi lo pubblica riceve una notifica."
        />
      ) : (
        <ol className="space-y-4">
          {posts.map(p => {
            const link = postLink(p)
            return (
              <li key={p.id} id={`post-${p.id}`} className={cn('space-y-3 rounded-xl border bg-card p-4', p.id === focus && 'border-primary')}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="font-semibold">
                      <Link href={`/social/${p.id}`} className="hover:underline">
                        {p.title}
                      </Link>
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      {formatDateTime(p.scheduledAt!)}
                      {p.ownerUserId && ` · ${p.ownerUserId === ctx.userId ? 'tocca a te' : (email.get(p.ownerUserId) ?? '')}`}
                    </p>
                  </div>
                  <span className="flex items-center gap-2">
                    <ChannelBadges channels={p.channels} />
                    <PostStateBadge state={p.state} late={p.late} />
                  </span>
                </div>
                {p.channels.map(c => {
                  const text = textFor(c, p.body, p.channelTexts)
                  const url = link ? linkWithUtm(link, c, p.id) : null
                  const open = CHANNELS[c].openUrl
                  return (
                    <section key={c} aria-label={channelLabel(c)} className="space-y-2 rounded-lg border p-3">
                      <h3 className="text-sm font-semibold">{channelLabel(c)}</h3>
                      <p className="text-sm break-words whitespace-pre-wrap">{text}</p>
                      {url && <p className="text-xs break-all text-muted-foreground">Link: {url}</p>}
                      <div className="flex flex-wrap gap-2">
                        <CopyButton text={text} label={`il testo per ${channelLabel(c)}`} />
                        {url && CHANNELS[c].clickableLinks && <CopyButton text={url} label={`il link per ${channelLabel(c)}`} />}
                        {open && (
                          <a
                            href={open}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-lg border px-3 text-sm font-medium hover:bg-muted"
                          >
                            Apri {channelLabel(c)}
                            <ExternalLink className="size-3.5" aria-hidden />
                            <span className="sr-only">(si apre in una nuova finestra)</span>
                          </a>
                        )}
                      </div>
                    </section>
                  )
                })}
                {p.media.length > 0 && (
                  <div className="space-y-2">
                    <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6" aria-label="Foto e video">
                      {p.media.map(m => (
                        <li key={m.id} className="aspect-square overflow-hidden rounded-lg border bg-muted">
                          {m.url && !isVideo(m.contentType) ? (
                            // eslint-disable-next-line @next/next/no-img-element -- short signed links
                            <img src={m.url} alt={m.name} className="size-full object-cover" />
                          ) : (
                            <span className="flex size-full items-center justify-center p-1 text-center text-xs break-all">{m.name}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                    <DownloadAll postId={p.id} count={p.media.length} />
                  </div>
                )}
                {canSend && <PublishButtons id={p.id} channels={p.channels} />}
              </li>
            )
          })}
        </ol>
      )}
      <SocialEmailSwitch initial={prefs.socialEmail} />
    </div>
  )
}
