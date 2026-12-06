import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ExternalLink, Pencil } from 'lucide-react'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { ChannelBadges, PostStateBadge } from '@/components/social/channel-badge'
import { CopyButton, DownloadAll, PostMoreActions, PublishButtons, StatsForm } from '@/components/social/post-actions'
import { PostPreview } from '@/components/social/post-preview'
import { Button } from '@/components/ui/button'
import { withUserDb } from '@/db/client'
import { can } from '@/features/members/permissions'
import { listMembers } from '@/features/members/service'
import { channelIssues, channelLabel, isVideo, linkWithUtm, textFor } from '@/features/social/channels'
import { businessContacts, getPost, postLink, postVisits } from '@/features/social/service'
import { getAppContext } from '@/lib/context'
import { formatDate, formatDateTime } from '@/lib/format'
import { guard } from '@/lib/guard'

export const metadata = { title: 'Post' }

export default async function PostPage({ params }: PageProps<'/social/[id]'>) {
  const ctx = await getAppContext()
  guard(ctx, 'social')
  const { id } = await params
  const { post, visits, business } = await withUserDb(ctx.userId, async tx => ({
    post: await getPost(tx, ctx.account.id, id),
    visits: await postVisits(tx, ctx.account.id, id),
    business: await businessContacts(tx, ctx.account.id),
  }))
  if (!post) notFound()
  const members = await listMembers({ userId: ctx.userId, accountId: ctx.account.id, role: ctx.role })
  const owner = members.find(m => m.userId === post.ownerUserId)?.email
  const canEdit = can(ctx.role, 'social', 'edit')
  const canSend = can(ctx.role, 'social', 'send')
  const canDelete = canEdit && (post.createdBy === ctx.userId || can(ctx.role, 'social', 'delete'))
  const link = postLink(post)
  const media = post.media.map(m => ({ key: m.id, url: m.url, video: isVideo(m.contentType), name: m.name }))
  const issues = channelIssues({ channels: post.channels, body: post.body, channelTexts: post.channelTexts, media: post.media, link }).filter(
    i => i.level === 'error',
  )

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/social', label: 'Social' }}
        title={post.title}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <PostStateBadge state={post.state} late={post.late} />
            <ChannelBadges channels={post.channels} />
            <span>{post.scheduledAt ? formatDateTime(post.scheduledAt) : 'Senza data'}</span>
            {owner && <span>· pubblica {owner}</span>}
          </span>
        }
        actions={
          canEdit ? (
            <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`/social/${post.id}/modifica`} />}>
              <Pencil aria-hidden />
              Modifica
            </Button>
          ) : undefined
        }
      />

      {post.state === 'due' && canSend && (
        <Panel title="È ora di pubblicarlo">
          <p className="mb-3 text-sm text-muted-foreground">Copia il testo, scarica le foto e pubblicalo dall’app del canale. Poi segnalo qui.</p>
          <PublishButtons id={post.id} channels={post.channels} />
        </Panel>
      )}
      {post.state === 'scheduled' && canSend && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3 text-sm">
          <span className="flex-1">Il {formatDateTime(post.scheduledAt!)} il CRM avvisa chi lo pubblica. L’hai già pubblicato?</span>
          <PublishButtons id={post.id} channels={post.channels} />
        </div>
      )}
      {issues.length > 0 && post.state !== 'published' && post.state !== 'skipped' && (
        <p role="alert" className="rounded-xl border border-warning/60 bg-card p-3 text-sm">
          Da sistemare prima di pubblicare: {issues.map(i => `${channelLabel(i.channel)}: ${i.text}`).join(' ')}
        </p>
      )}

      {post.state === 'published' && (
        <Panel title="Risultati">
          <p className="mb-3 text-sm text-muted-foreground">
            Pubblicato il {formatDateTime(post.publishedAt ?? post.scheduledAt!)}.{' '}
            {Object.entries(post.publishedUrls).map(([c, u]) => (
              <a key={c} href={u} target="_blank" rel="noopener noreferrer" className="mr-2 inline-flex items-center gap-1 underline">
                Apri su {channelLabel(c as never)}
                <ExternalLink className="size-3.5" aria-hidden />
                <span className="sr-only">(si apre in una nuova finestra)</span>
              </a>
            ))}
          </p>
          <StatsForm id={post.id} stats={post.stats} canEdit={canEdit} />
          {(post.landingPageId || link) && (
            <p className="mt-3 text-sm">
              Visite arrivate dal post sulle landing page del CRM: <span className="font-semibold tabular-nums">{visits.total}</span>
              {visits.total > 0 &&
                ` (${Object.entries(visits.byChannel)
                  .map(([c, n]) => `${channelLabel(c as never)} ${n}`)
                  .join(', ')})`}
            </p>
          )}
        </Panel>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          {post.channels.map(c => {
            const text = textFor(c, post.body, post.channelTexts)
            return (
              <Panel key={c} title={channelLabel(c)}>
                <p className="text-sm break-words whitespace-pre-wrap">{text || <span className="text-muted-foreground">Senza testo</span>}</p>
                {link && <p className="mt-2 text-xs break-all text-muted-foreground">Link: {linkWithUtm(link, c, post.landingPageId ? post.id : null)}</p>}
                <div className="mt-3">
                  <CopyButton text={text} label={`il testo per ${channelLabel(c)}`} />
                </div>
              </Panel>
            )
          })}
          <Panel title="Foto e video">
            {post.media.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nessuna foto o video.</p>
            ) : (
              <>
                <ul className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {post.media.map(m => (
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
                <DownloadAll postId={post.id} count={post.media.length} />
              </>
            )}
          </Panel>
          <Panel title="Collegamenti">
            <ul className="space-y-1 text-sm">
              {post.eventId && post.eventName && (
                <li>
                  Evento:{' '}
                  <Link href={`/eventi/${post.eventId}`} className="underline">
                    {post.eventName}
                  </Link>
                </li>
              )}
              {post.occasionName && (
                <li>
                  Occasione: {post.occasionName}
                  {post.occasionDate && ` (${formatDate(post.occasionDate)})`}
                </li>
              )}
              {post.productId && post.productName && (
                <li>
                  Prodotto:{' '}
                  <Link href={`/prodotti/${post.productId}`} className="underline">
                    {post.productName}
                  </Link>
                </li>
              )}
              {post.landingPageId && post.landingPageName && (
                <li>
                  Landing page:{' '}
                  <Link href={`/landing/${post.landingPageId}`} className="underline">
                    {post.landingPageName}
                  </Link>
                </li>
              )}
              {!post.eventName && !post.occasionName && !post.productName && !post.landingPageName && (
                <li className="text-muted-foreground">Nessun collegamento.</li>
              )}
              {post.note && <li>Nota: {post.note}</li>}
            </ul>
          </Panel>
          <PostMoreActions id={post.id} title={post.title} canDraft={canSend && post.status !== 'draft'} canDelete={canDelete} />
        </div>
        <aside aria-label="Anteprima" className="space-y-3">
          {post.channels.map(c => (
            <div key={c} className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Anteprima su {channelLabel(c)}</p>
              <PostPreview channel={c} text={textFor(c, post.body, post.channelTexts)} media={media} link={link} business={business.name} postId={post.id} />
            </div>
          ))}
        </aside>
      </div>
    </div>
  )
}
