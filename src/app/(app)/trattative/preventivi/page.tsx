import Link from 'next/link'
import { Plus } from 'lucide-react'
import { PageHeader } from '@/components/layout/page-header'
import { EmptyState } from '@/components/layout/empty-state'
import { Button } from '@/components/ui/button'
import { withUserDb } from '@/db/client'
import type { QuoteStatus } from '@/db/schema'
import { can } from '@/features/members/permissions'
import { listQuotes, QUOTE_STATUS_LABEL } from '@/features/sales/quotes'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { formatEuro } from '@/lib/money'

export const metadata = { title: 'Preventivi' }

const STATUSES = Object.keys(QUOTE_STATUS_LABEL) as QuoteStatus[]
const day = (d: string | null) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('it-IT') : '—')

export default async function QuotesPage({ searchParams }: PageProps<'/trattative/preventivi'>) {
  const ctx = await getAppContext()
  guard(ctx, 'sales')
  const sp = await searchParams
  const status = typeof sp.stato === 'string' && (STATUSES as string[]).includes(sp.stato) ? (sp.stato as QuoteStatus) : null
  const rows = await withUserDb(ctx.userId, tx => listQuotes(tx, ctx.account.id, { status }, 500))
  const canEdit = can(ctx.role, 'sales', 'edit')
  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/trattative', label: 'Trattative' }}
        title="Preventivi"
        description="I preventivi prendono il numero quando li invii o li consegni; da quel momento non cambiano più."
        actions={
          <>
            {canEdit && (
              <Button size="sm" nativeButton={false} render={<Link href="/trattative/preventivi/nuovo" />}>
                <Plus aria-hidden />
                Nuovo preventivo
              </Button>
            )}
            <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/trattative/catalogo" />}>
              Catalogo
            </Button>
          </>
        }
      />
      <nav aria-label="Stato" className="flex flex-wrap gap-1 text-sm">
        {[null, ...STATUSES].map(s => (
          <Link
            key={s ?? 'all'}
            href={s ? `/trattative/preventivi?stato=${s}` : '/trattative/preventivi'}
            aria-current={s === status ? 'page' : undefined}
            className={`rounded-md border px-2 py-1 ${s === status ? 'bg-muted font-medium' : 'bg-card'}`}
          >
            {s ? QUOTE_STATUS_LABEL[s] : 'Tutti'}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <EmptyState
          title={status ? `Nessun preventivo “${QUOTE_STATUS_LABEL[status].toLowerCase()}”` : 'Ancora nessun preventivo'}
          text={status ? undefined : 'Parti da una trattativa o da un cliente: le righe si prendono dal catalogo o si scrivono a mano.'}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th className="p-2 font-medium">Numero</th>
                <th className="p-2 font-medium">Cliente</th>
                <th className="p-2 font-medium">Oggetto</th>
                <th className="p-2 font-medium">Stato</th>
                <th className="p-2 text-right font-medium">Totale</th>
                <th className="p-2 font-medium">Valido fino al</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map(q => (
                <tr key={q.id}>
                  <td className="p-2">
                    <Link href={`/trattative/preventivi/${q.id}`} className="font-medium hover:underline">
                      {q.number ?? 'Bozza'}
                    </Link>
                  </td>
                  <td className="p-2">{q.customer ?? '—'}</td>
                  <td className="p-2">{q.title ?? '—'}</td>
                  <td className="p-2">{QUOTE_STATUS_LABEL[q.status]}</td>
                  <td className="p-2 text-right tabular-nums">{formatEuro(q.totalCents)}</td>
                  <td className="p-2">{day(q.validUntil)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
