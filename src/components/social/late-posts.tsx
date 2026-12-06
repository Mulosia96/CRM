import Link from 'next/link'
import { withUserDb } from '@/db/client'
import { can } from '@/features/members/permissions'
import { latePosts } from '@/features/social/service'
import type { AppContext } from '@/lib/context'
import { formatDateTime } from '@/lib/format'
import { ChannelBadges } from './channel-badge'

/** "Post rimasti indietro" on the home page (tappa 16, Task 3): to publish for more than 2 days, not marked. */
export async function LatePosts({ ctx }: { ctx: AppContext }) {
  if (!can(ctx.role, 'social', 'view')) return null
  const rows = await withUserDb(ctx.userId, tx => latePosts(tx, ctx.account.id))
  if (rows.length === 0) return null
  return (
    <section aria-labelledby="late-posts" className="rounded-xl border border-warning/60 bg-card p-4">
      <h2 id="late-posts" className="mb-1 font-semibold">
        Post rimasti indietro
      </h2>
      <p className="mb-2 text-sm text-muted-foreground">Erano da pubblicare da più di due giorni: pubblicali e segnali, oppure saltali.</p>
      <ul className="divide-y text-sm">
        {rows.slice(0, 5).map(p => (
          <li key={p.id} className="flex flex-wrap items-center gap-2 py-2">
            <Link href={`/social/da-pubblicare?post=${p.id}`} className="min-w-0 flex-1 font-medium hover:underline">
              {p.title}
            </Link>
            <ChannelBadges channels={p.channels} />
            <span className="text-xs text-muted-foreground tabular-nums">{formatDateTime(p.scheduledAt!)}</span>
          </li>
        ))}
      </ul>
      {rows.length > 5 && (
        <Link href="/social?vista=elenco&stato=due" className="mt-2 inline-block text-sm underline">
          Vedi tutti ({rows.length})
        </Link>
      )}
    </section>
  )
}
