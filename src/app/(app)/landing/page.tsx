import Link from 'next/link'
import { Plus } from 'lucide-react'
import { EmptyState } from '@/components/layout/empty-state'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { withUserDb } from '@/db/client'
import { listPages } from '@/features/landing/service'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'

export const metadata = { title: 'Landing page' }

const STATUS_LABEL = { draft: 'Bozza', published: 'Pubblicata', off: 'Spenta' } as const

const pct = (sent: number, visits: number) => (visits > 0 ? `${Math.round((sent / visits) * 1000) / 10}%`.replace('.', ',') : '–')

/** The landing pages of the business (tappa 13, Task 3): state, visits, submissions and the percentage. */
export default async function LandingListPage() {
  const ctx = await getAppContext()
  guard(ctx, 'sites')
  const pages = await withUserDb(ctx.userId, tx => listPages(tx, ctx.account.id))
  const canEdit = can(ctx.role, 'sites', 'edit')
  const n = (v: number) => v.toLocaleString('it-IT')
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <PageHeader
        help="/guida/landing"
        title="Landing page"
        description="Pagine con un modulo, da pubblicare con un link o un QR code: chi le compila entra nel CRM."
        actions={
          canEdit && (
            <Button nativeButton={false} render={<Link href="/landing/nuova" />}>
              <Plus aria-hidden />
              Nuova landing page
            </Button>
          )
        }
      />
      <Panel className="p-0">
        {pages.length === 0 ? (
          <EmptyState
            title="Nessuna landing page."
            text="Parti da un modello (contatti, newsletter, evento, preventivo, promozione) o da una pagina bianca."
            action={
              canEdit && (
                <Button nativeButton={false} render={<Link href="/landing/nuova" />}>
                  Crea la prima pagina
                </Button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Le tue landing page</caption>
              <thead className="text-left text-muted-foreground">
                <tr className="border-b">
                  <th scope="col" className="px-4 py-2 font-medium">
                    Pagina
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Stato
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
                {pages.map(p => (
                  <tr key={p.id}>
                    <td className="px-4 py-3">
                      <Link href={`/landing/${p.id}`} className="font-medium hover:underline">
                        {p.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={p.status === 'published' ? 'default' : 'secondary'}>{STATUS_LABEL[p.status]}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{n(p.visits)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{n(p.submissions)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{pct(p.submissions, p.visits)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  )
}
