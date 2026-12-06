import Link from 'next/link'
import { eq } from 'drizzle-orm'
import { notFound } from 'next/navigation'
import { EmptyState } from '@/components/layout/empty-state'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { Snippet } from '@/app/(app)/contatti/moduli/form-editor'
import { withUserDb } from '@/db/client'
import { accounts } from '@/db/schema'
import { formsOf } from '@/features/landing/blocks'
import { getPage, pageStats, pageUsedBy, publicBase } from '@/features/landing/service'
import { can } from '@/features/members/permissions'
import { postsOf } from '@/features/social/service'
import { getAppContext } from '@/lib/context'
import { formatDate } from '@/lib/format'
import { guard } from '@/lib/guard'

export const metadata = { title: 'Risultati della landing page' }

const SOURCE = { campaign: 'Campagne e email', social: 'Social', qr: 'QR code', other: 'Altro (link diretto, Google…)' } as const
const n = (v: number) => v.toLocaleString('it-IT')
const pct = (a: number, b: number) => (b > 0 ? `${(Math.round((a / b) * 1000) / 10).toLocaleString('it-IT')}%` : '–')

/** Visits, submissions and where they come from (tappa 13, Task 7), with the link, the QR code and the links. */
export default async function LandingResultsPage({ params }: PageProps<'/landing/[id]/risultati'>) {
  const { id } = await params
  const ctx = await getAppContext()
  guard(ctx, 'sites')
  const data = await withUserDb(ctx.userId, async tx => {
    const page = await getPage(tx, ctx.account.id, id)
    if (!page) return null
    const [acc] = await tx.select({ slug: accounts.publicSlug }).from(accounts).where(eq(accounts.id, ctx.account.id))
    return {
      page,
      slug: acc?.slug ?? null,
      stats: await pageStats(tx, ctx.account.id, id),
      used: await pageUsedBy(tx, ctx.account.id, id),
      // Tappa 16: the posts that bring people to the page.
      posts: can(ctx.role, 'social', 'view') ? await postsOf(tx, ctx.account.id, { landingPageId: id }) : [],
    }
  })
  if (!data) notFound()
  const { page, slug, stats, used, posts } = data
  const url = slug ? `${publicBase()}/p/${slug}/${page.slug}` : null
  const online = page.status === 'published' && url
  const formIds = formsOf(page.published ?? page.draft)
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: `/landing/${page.id}`, label: page.name }}
        help="/guida/landing"
        title={`Risultati: ${page.name}`}
        description="Gli ultimi 30 giorni."
      />
      <Panel title="Link e QR code">
        {online ? (
          <div className="space-y-3">
            <Snippet code={url} />
            <p className="text-sm text-muted-foreground">
              Per sapere da dove arrivano le visite, aggiungi al link <code>?utm_source=facebook</code>, <code>instagram</code>, <code>whatsapp</code> o{' '}
              <code>newsletter</code>. Il QR code lo fa da solo.
            </p>
            <div className="flex flex-wrap gap-2">
              <a href={`/landing/${page.id}/qr?formato=png`} download className="rounded-lg border px-3 py-2 text-sm font-medium hover:bg-accent">
                Scarica il QR code (PNG)
              </a>
              <a href={`/landing/${page.id}/qr?formato=svg`} download className="rounded-lg border px-3 py-2 text-sm font-medium hover:bg-accent">
                Scarica il QR code (SVG, per la stampa)
              </a>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Pubblica la pagina per avere il link e il QR code.</p>
        )}
      </Panel>
      <div className="grid gap-4 sm:grid-cols-4">
        {(
          [
            ['Visite', n(stats.visits)],
            ['Persone diverse', n(stats.people)],
            ['Invii', n(stats.submissions)],
            ['Percentuale', pct(stats.submissions, stats.visits)],
          ] as const
        ).map(([label, value]) => (
          <Panel key={label}>
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="text-2xl font-semibold tabular-nums">{value}</p>
          </Panel>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Le visite si contano sempre, senza cookie. Le persone diverse solo per chi ha detto sì al banner dei cookie: sono meno delle visite vere.
      </p>
      <Panel title="Da dove arrivano" className="p-0 [&>div]:px-4 [&>div]:pt-4">
        {stats.bySource.length === 0 ? (
          <EmptyState title="Ancora nessuna visita." />
        ) : (
          <table className="w-full text-sm">
            <caption className="sr-only">Visite e invii per provenienza</caption>
            <thead className="text-left text-muted-foreground">
              <tr className="border-b">
                <th scope="col" className="px-4 py-2 font-medium">
                  Da dove
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Visite
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Invii
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Percentuale
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {stats.bySource.map(r => (
                <tr key={r.source}>
                  <th scope="row" className="px-4 py-2 text-left font-normal">
                    {SOURCE[r.source]}
                  </th>
                  <td className="px-4 py-2 text-right tabular-nums">{n(r.visits)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{n(r.submissions)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{pct(r.submissions, r.visits)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      {stats.byDay.length > 0 && (
        <Panel title="Giorno per giorno" className="p-0 [&>div]:px-4 [&>div]:pt-4">
          <table className="w-full text-sm">
            <caption className="sr-only">Visite e invii per giorno</caption>
            <thead className="text-left text-muted-foreground">
              <tr className="border-b">
                <th scope="col" className="px-4 py-2 font-medium">
                  Giorno
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Visite
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Invii
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {stats.byDay.map(r => (
                <tr key={r.day}>
                  <th scope="row" className="px-4 py-2 text-left font-normal">
                    {formatDate(r.day)}
                  </th>
                  <td className="px-4 py-2 text-right tabular-nums">{n(r.visits)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{n(r.submissions)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
      <Panel title="Collegato a">
        <ul className="list-inside list-disc space-y-1 text-sm">
          {formIds.length > 0 && (
            <li>
              {formIds.length === 1 ? 'Un modulo' : `${formIds.length} moduli`}:{' '}
              <Link href="/contatti/moduli" className="underline">
                vedi in Moduli
              </Link>
            </li>
          )}
          {used.campaigns.map(c => (
            <li key={c.id}>
              Campagna{' '}
              <a href={`/campagne/${c.id}`} className="underline">
                {c.name}
              </a>
            </li>
          ))}
          {used.automations.map(a => (
            <li key={a.id}>
              Automazione{' '}
              <a href={`/automazioni/${a.id}`} className="underline">
                {a.name}
              </a>
              {a.status === 'active' ? ' (accesa)' : ''}
            </li>
          ))}
          {posts.map(p => (
            <li key={p.id}>
              Post{' '}
              <Link href={`/social/${p.id}`} className="underline">
                {p.title}
              </Link>
            </li>
          ))}
          {formIds.length === 0 && used.campaigns.length === 0 && used.automations.length === 0 && posts.length === 0 && <li>Niente per ora.</li>}
        </ul>
      </Panel>
    </div>
  )
}
