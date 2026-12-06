import Link from 'next/link'
import { Panel } from '@/components/layout/panel'
import type { PostRow } from '@/features/social/service'
import { formatDateTime } from '@/lib/format'
import { ChannelBadges, PostStateBadge } from './channel-badge'

/** "Post" on the page of an event, a product or a landing page (tappa 16, Task 2): the posts tied to it. */
export function SocialPostsBox({ posts, newHref }: { posts: PostRow[]; newHref?: string }) {
  return (
    <Panel title="Post">
      {posts.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nessun post collegato.</p>
      ) : (
        <ul className="divide-y text-sm">
          {posts.map(p => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 py-2">
              <Link href={`/social/${p.id}`} className="min-w-0 flex-1 font-medium hover:underline">
                {p.title}
              </Link>
              <ChannelBadges channels={p.channels} />
              <span className="text-xs text-muted-foreground tabular-nums">{p.scheduledAt ? formatDateTime(p.scheduledAt) : 'Senza data'}</span>
              <PostStateBadge state={p.state} late={p.late} />
            </li>
          ))}
        </ul>
      )}
      {newHref && (
        <Link href={newHref} className="mt-2 inline-block text-sm font-medium underline">
          Prepara un post
        </Link>
      )}
    </Panel>
  )
}
