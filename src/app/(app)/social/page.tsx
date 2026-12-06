import Link from 'next/link'
import { and, asc, eq, gte, lt } from 'drizzle-orm'
import { CalendarDays, CalendarRange, Download, List, Plus, Send } from 'lucide-react'
import { EmptyState } from '@/components/layout/empty-state'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { ChannelBadges, PostStateBadge } from '@/components/social/channel-badge'
import { MonthIdeas } from '@/components/social/month-ideas'
import { SocialCalendar } from '@/components/social/social-calendar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { withUserDb } from '@/db/client'
import { events } from '@/db/schema'
import { aiAvailable } from '@/features/ai/provider'
import { aiEnabledFor } from '@/features/ai/run'
import { upcomingOccasions } from '@/features/events/occasions'
import { listOccasions } from '@/features/events/own-occasions'
import { can } from '@/features/members/permissions'
import { listMembers } from '@/features/members/service'
import {
  monthCells,
  nextMonth,
  occasionPostHref,
  occasionsBetween,
  parseAnchor,
  parseView,
  rangeOf,
  SOCIAL_STATES,
  socialFilters,
  socialQuery,
  weekDays,
} from '@/features/social/calendar'
import { channelLabel, SOCIAL_CHANNELS, STATE_LABEL } from '@/features/social/channels'
import { listPosts } from '@/features/social/service'
import { getAppContext } from '@/lib/context'
import { formatDate, formatDateTime } from '@/lib/format'
import { guard } from '@/lib/guard'
import { addDays, romeDay, romeLocalToUtc, utcToRomeLocal } from '@/lib/rome-time'
import { cn } from '@/lib/utils'

export const metadata = { title: 'Social' }

const selectClass = 'h-9 rounded-lg border border-input bg-card px-2 text-sm'
const tab = (on: boolean) => cn('inline-flex items-center gap-1 rounded-md border px-2 py-1', on ? 'bg-muted font-medium' : 'bg-card')
const monthLabel = (month: string) => new Date(`${month}-01T12:00:00Z`).toLocaleDateString('it-IT', { month: 'long', year: 'numeric', timeZone: 'UTC' })

/** /social: the calendar of the posts (month or week) with events and occasions, or the list with filters and Excel. */
export default async function SocialPage({ searchParams }: PageProps<'/social'>) {
  const ctx = await getAppContext()
  guard(ctx, 'social')
  const sp = await searchParams
  const view = parseView(sp.vista)
  const today = romeDay(new Date())
  const anchor = parseAnchor(sp, today)
  const f = socialFilters(sp)
  const canEdit = can(ctx.role, 'social', 'edit')
  const canSend = can(ctx.role, 'social', 'send')
  const seesEvents = can(ctx.role, 'campaigns', 'view')
  const range = view === 'elenco' ? null : rangeOf(view, anchor)
  const now = new Date()

  const { posts, evs, own } = await withUserDb(ctx.userId, async tx => ({
    posts: await listPosts(
      tx,
      ctx.account.id,
      range
        ? {
            from: romeLocalToUtc(`${range.from}T00:00`),
            to: romeLocalToUtc(`${range.to}T00:00`),
            channel: f.channel ?? undefined,
            ownerUserId: f.ownerUserId ?? undefined,
          }
        : {
            from: f.from ? romeLocalToUtc(`${f.from}T00:00`) : undefined,
            to: f.to ? romeLocalToUtc(`${addDays(f.to, 1)}T00:00`) : undefined,
            channel: f.channel ?? undefined,
            state: f.state ?? undefined,
            ownerUserId: f.ownerUserId ?? undefined,
            q: f.q ?? undefined,
            limit: 500,
          },
      now,
    ),
    evs:
      range && seesEvents
        ? await tx
            .select({ id: events.id, name: events.name, startsOn: events.startsOn, endsOn: events.endsOn })
            .from(events)
            .where(and(eq(events.accountId, ctx.account.id), lt(events.startsOn, range.to), gte(events.endsOn, range.from)))
            .orderBy(asc(events.startsOn))
        : [],
    own: seesEvents ? await listOccasions(tx, ctx.account.id) : [],
  }))
  const members = await listMembers({ userId: ctx.userId, accountId: ctx.account.id, role: ctx.role })
  const email = new Map(members.map(m => [m.userId, m.email]))
  const ai = canEdit && aiAvailable() && (await aiEnabledFor(ctx.account.id))
  const month = anchor.slice(0, 7)
  const nextOccasions = upcomingOccasions(own, today, 30).slice(0, 6)
  const due = posts.filter(p => p.state === 'due').length
  const filtered = view === 'elenco' && Object.values(f).some(Boolean)

  // Days shown and how to move between them.
  const cells = view === 'settimana' ? weekDays(range!.from) : monthCells(month)
  const prev = view === 'settimana' ? `?vista=settimana&giorno=${addDays(range!.from, -7)}` : `?mese=${nextMonth(month, -1)}`
  const next = view === 'settimana' ? `?vista=settimana&giorno=${addDays(range!.from, 7)}` : `?mese=${nextMonth(month)}`
  const title = view === 'settimana' ? `Settimana dal ${formatDate(range!.from)}` : monthLabel(month)
  const keep = socialQuery({ channel: f.channel, ownerUserId: f.ownerUserId }).replace(/^\?/, '&')

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <PageHeader
        help="/guida/social"
        title="Social"
        description="I post per Facebook, Instagram e gli altri canali: li prepari qui, il CRM ti avvisa quando è ora e tu li pubblichi con un copia e incolla."
        actions={
          <>
            {canEdit && (
              <Button size="sm" nativeButton={false} render={<Link href="/social/nuovo" />}>
                <Plus aria-hidden />
                Nuovo post
              </Button>
            )}
            <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/social/da-pubblicare" />}>
              <Send aria-hidden />
              Da pubblicare
            </Button>
            {ai && view !== 'elenco' && <MonthIdeas month={month} label={monthLabel(month)} />}
          </>
        }
      />

      <nav aria-label="Vista" className="flex flex-wrap gap-1 text-sm">
        <Link href={`/social?mese=${month}`} aria-current={view === 'mese' ? 'page' : undefined} className={tab(view === 'mese')}>
          <CalendarDays className="size-4" aria-hidden />
          Mese
        </Link>
        <Link
          href={`/social?vista=settimana&giorno=${view === 'mese' ? (month === today.slice(0, 7) ? today : `${month}-01`) : anchor}`}
          aria-current={view === 'settimana' ? 'page' : undefined}
          className={tab(view === 'settimana')}
        >
          <CalendarRange className="size-4" aria-hidden />
          Settimana
        </Link>
        <Link href="/social?vista=elenco" aria-current={view === 'elenco' ? 'page' : undefined} className={tab(view === 'elenco')}>
          <List className="size-4" aria-hidden />
          Elenco
        </Link>
      </nav>

      {view === 'elenco' ? (
        <>
          <form className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-3" aria-label="Filtri">
            <input type="hidden" name="vista" value="elenco" />
            <div className="space-y-1">
              <Label htmlFor="f-cerca">Cerca</Label>
              <Input id="f-cerca" name="cerca" defaultValue={f.q ?? ''} placeholder="Titolo o testo" className="w-44" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="f-canale">Canale</Label>
              <select id="f-canale" name="canale" defaultValue={f.channel ?? ''} className={selectClass}>
                <option value="">Tutti</option>
                {SOCIAL_CHANNELS.map(c => (
                  <option key={c} value={c}>
                    {channelLabel(c)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="f-stato">Stato</Label>
              <select id="f-stato" name="stato" defaultValue={f.state ?? ''} className={selectClass}>
                <option value="">Tutti</option>
                {SOCIAL_STATES.map(s => (
                  <option key={s} value={s}>
                    {STATE_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="f-resp">Responsabile</Label>
              <select id="f-resp" name="responsabile" defaultValue={f.ownerUserId ?? ''} className={`${selectClass} max-w-56`}>
                <option value="">Tutti</option>
                {members.map(m => (
                  <option key={m.userId} value={m.userId}>
                    {m.email}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="f-dal">Dal</Label>
              <Input id="f-dal" name="dal" type="date" defaultValue={f.from ?? ''} className="w-40" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="f-al">Al</Label>
              <Input id="f-al" name="al" type="date" defaultValue={f.to ?? ''} className="w-40" />
            </div>
            <Button type="submit" size="sm" variant="outline">
              Filtra
            </Button>
            {filtered && (
              <Link href="/social?vista=elenco" className="self-center text-sm underline">
                Togli i filtri
              </Link>
            )}
            {can(ctx.role, 'social', 'export') && (
              <Button size="sm" variant="outline" nativeButton={false} render={<a href={`/social/excel${socialQuery(f)}`} />} className="ml-auto">
                <Download aria-hidden />
                Excel
              </Button>
            )}
          </form>
          {posts.length === 0 ? (
            <EmptyState
              title={filtered ? 'Nessun post con questi filtri' : 'Ancora nessun post'}
              text={filtered ? undefined : 'Prepara il primo post: scegli i canali, scrivi il testo (anche con l’assistente), aggiungi le foto e il giorno.'}
            />
          ) : (
            <div className="overflow-x-auto rounded-xl border bg-card">
              <table className="w-full text-sm">
                <caption className="sr-only">I post</caption>
                <thead className="border-b text-left text-muted-foreground">
                  <tr>
                    <th scope="col" className="p-2 font-medium">
                      Post
                    </th>
                    <th scope="col" className="p-2 font-medium">
                      Canali
                    </th>
                    <th scope="col" className="p-2 font-medium">
                      Quando
                    </th>
                    <th scope="col" className="p-2 font-medium">
                      Stato
                    </th>
                    <th scope="col" className="p-2 font-medium">
                      Responsabile
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {posts.map(p => (
                    <tr key={p.id}>
                      <td className="p-2">
                        <Link href={`/social/${p.id}`} className="font-medium hover:underline">
                          {p.title}
                        </Link>
                        {p.mediaCount > 0 && (
                          <span className="block text-xs text-muted-foreground">{p.mediaCount === 1 ? '1 file' : `${p.mediaCount} file`}</span>
                        )}
                      </td>
                      <td className="p-2">
                        <ChannelBadges channels={p.channels} />
                      </td>
                      <td className="p-2 tabular-nums">{p.scheduledAt ? formatDateTime(p.scheduledAt) : '—'}</td>
                      <td className="p-2">
                        <PostStateBadge state={p.state} late={p.late} />
                      </td>
                      <td className="p-2">{(p.ownerUserId && email.get(p.ownerUserId)) || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <>
          {due > 0 && (
            <p className="rounded-xl border border-warning/60 bg-card p-3 text-sm">
              {due === 1 ? 'C’è 1 post' : `Ci sono ${due} post`} da pubblicare.{' '}
              <Link href="/social/da-pubblicare" className="font-medium underline">
                Apri “Da pubblicare”
              </Link>
            </p>
          )}
          <section aria-labelledby="social-cal-title" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="social-cal-title" className="font-semibold first-letter:uppercase">
                {title}
              </h2>
              <nav aria-label={view === 'settimana' ? 'Settimane' : 'Mesi'} className="flex gap-1 text-sm">
                <Link href={`/social${prev}${keep}`} className="rounded-md border bg-card px-2 py-1">
                  ← {view === 'settimana' ? 'Settimana prima' : 'Mese prima'}
                </Link>
                <Link
                  href={`/social${view === 'settimana' ? `?vista=settimana&giorno=${today}` : `?mese=${today.slice(0, 7)}`}${keep}`}
                  className="rounded-md border bg-card px-2 py-1"
                >
                  Oggi
                </Link>
                <Link href={`/social${next}${keep}`} className="rounded-md border bg-card px-2 py-1">
                  {view === 'settimana' ? 'Settimana dopo' : 'Mese dopo'} →
                </Link>
              </nav>
            </div>
            <form className="flex flex-wrap items-end gap-2 text-sm" aria-label="Filtri del calendario">
              {view === 'settimana' ? (
                <>
                  <input type="hidden" name="vista" value="settimana" />
                  <input type="hidden" name="giorno" value={range!.from} />
                </>
              ) : (
                <input type="hidden" name="mese" value={month} />
              )}
              <div className="space-y-1">
                <Label htmlFor="c-canale">Canale</Label>
                <select id="c-canale" name="canale" defaultValue={f.channel ?? ''} className={selectClass}>
                  <option value="">Tutti</option>
                  {SOCIAL_CHANNELS.map(c => (
                    <option key={c} value={c}>
                      {channelLabel(c)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="c-resp">Responsabile</Label>
                <select id="c-resp" name="responsabile" defaultValue={f.ownerUserId ?? ''} className={`${selectClass} max-w-56`}>
                  <option value="">Tutti</option>
                  {members.map(m => (
                    <option key={m.userId} value={m.userId}>
                      {m.email}
                    </option>
                  ))}
                </select>
              </div>
              <Button type="submit" size="sm" variant="outline">
                Filtra
              </Button>
            </form>
            <SocialCalendar
              cells={cells}
              week={view === 'settimana'}
              today={today}
              canCreate={canEdit}
              posts={posts
                .filter(p => p.scheduledAt)
                .map(p => {
                  const local = utcToRomeLocal(p.scheduledAt!)
                  return {
                    id: p.id,
                    title: p.title,
                    day: local.slice(0, 10),
                    time: local.slice(11),
                    state: p.state,
                    late: p.late,
                    channels: p.channels,
                    movable: canEdit && (p.status === 'draft' || (p.status === 'scheduled' && canSend)),
                  }
                })}
              events={evs}
              occasions={occasionsBetween(own, range!.from, range!.to)}
            />
          </section>
          {canEdit && nextOccasions.length > 0 && (
            <Panel title="Idee dalle occasioni in arrivo">
              <ul className="divide-y text-sm">
                {nextOccasions.map(o => (
                  <li key={`${o.date}-${o.name}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                    <span className="w-24 text-muted-foreground tabular-nums">{formatDate(o.date)}</span>
                    <span className="min-w-0 flex-1 font-medium">{o.name}</span>
                    <Link href={occasionPostHref({ key: o.own ? `own:${o.name}` : o.name, name: o.name, date: o.date })} className="font-medium underline">
                      Prepara un post
                      <span className="sr-only"> per {o.name}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </>
      )}
    </div>
  )
}
