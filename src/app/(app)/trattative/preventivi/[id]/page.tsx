import Link from 'next/link'
import { notFound } from 'next/navigation'
import { FileText } from 'lucide-react'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { QuoteControls } from '@/components/sales/quote-controls'
import { QuoteEditor } from '@/components/sales/quote-editor'
import { Button } from '@/components/ui/button'
import { withUserDb } from '@/db/client'
import { can } from '@/features/members/permissions'
import { getDeal } from '@/features/sales/deals'
import { listPipelines } from '@/features/sales/pipelines'
import { getQuote, QUOTE_STATUS_LABEL } from '@/features/sales/quotes'
import { getAppContext } from '@/lib/context'
import { assistantStateFor } from '@/features/ai/state'
import { formatDateTime } from '@/lib/format'
import { guard } from '@/lib/guard'
import { formatEuro } from '@/lib/money'

export const metadata = { title: 'Preventivo' }

const UUID = /^[0-9a-f-]{36}$/i
const day = (d: string | null) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('it-IT', { dateStyle: 'long' }) : '—')

export default async function QuotePage({ params }: PageProps<'/trattative/preventivi/[id]'>) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const ctx = await getAppContext()
  guard(ctx, 'sales')
  const data = await withUserDb(ctx.userId, async tx => {
    const quote = await getQuote(tx, ctx.account.id, id)
    if (!quote) return null
    const deal = quote.dealId ? await getDeal(tx, ctx.account.id, quote.dealId) : null
    const won =
      deal && deal.stageKind === 'open'
        ? (await listPipelines(tx, ctx.account.id)).find(p => p.id === deal.pipelineId)?.stages.find(s => s.kind === 'won')
        : undefined
    return { quote, deal, won }
  })
  if (!data) notFound()
  const { quote: q, deal, won } = data
  const isDraft = q.status === 'draft'
  const canEdit = can(ctx.role, 'sales', 'edit')
  const canSeeContacts = can(ctx.role, 'contacts', 'view')
  const s = q.snapshot

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={deal ? { href: `/trattative/${deal.id}`, label: deal.title } : { href: '/trattative/preventivi', label: 'Preventivi' }}
        title={isDraft ? `Bozza di preventivo${q.version > 1 ? ` (versione ${q.version})` : ''}` : `Preventivo ${q.number}`}
        description={
          <>
            {QUOTE_STATUS_LABEL[q.status]}
            {q.customer && ` · ${q.customer}`}
            {q.sentAt && ` · dato il ${formatDateTime(q.sentAt)}`}
          </>
        }
        actions={
          !isDraft && (
            <Button size="sm" variant="outline" nativeButton={false} render={<a href={`/trattative/preventivi/${q.id}/pdf`} target="_blank" rel="noopener" />}>
              <FileText aria-hidden />
              PDF
            </Button>
          )
        }
      />
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        {q.contactId && (
          <span>
            Persona:{' '}
            {canSeeContacts ? (
              <Link href={`/contatti/${q.contactId}`} className="underline">
                {q.customer}
              </Link>
            ) : (
              q.customer
            )}
          </span>
        )}
        {q.companyId && canSeeContacts && (
          <Link href={`/aziende/${q.companyId}`} className="underline">
            Pagina dell’azienda
          </Link>
        )}
        {q.previousId && (
          <Link href={`/trattative/preventivi/${q.previousId}`} className="underline">
            Versione precedente
          </Link>
        )}
        {!q.customer && isDraft && <span className="text-muted-foreground">Senza cliente: per darlo serve una persona o un’azienda.</span>}
      </div>

      <QuoteControls
        quoteId={q.id}
        status={q.status}
        isDraft={isDraft}
        canEdit={canEdit}
        canDelete={can(ctx.role, 'sales', 'delete')}
        canSend={can(ctx.role, 'sales', 'send')}
        wonStage={deal && won ? { dealId: deal.id, stageId: won.id, dealTitle: deal.title } : null}
        ai={(await assistantStateFor({ accountId: ctx.account.id, role: ctx.role })).show}
      />

      {isDraft && canEdit ? (
        <QuoteEditor
          quoteId={q.id}
          canSend={can(ctx.role, 'sales', 'send')}
          initial={{ title: q.title, validUntil: q.validUntil, notes: q.notes, terms: q.terms, discountPercent: q.discountPercent, lines: q.lines }}
        />
      ) : (
        <Panel title={s?.title ?? q.title ?? 'Righe'}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th className="p-2 font-medium">Descrizione</th>
                  <th className="p-2 text-right font-medium">Quantità</th>
                  <th className="p-2 text-right font-medium">Prezzo</th>
                  <th className="p-2 text-right font-medium">Sconto</th>
                  <th className="p-2 text-right font-medium">IVA</th>
                  <th className="p-2 text-right font-medium">Importo</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {(s?.lines ?? q.lines.map(l => ({ ...l, netCents: 0 }))).map((l, i) => (
                  <tr key={i}>
                    <td className="p-2">
                      {l.name}
                      {l.description && <span className="block text-muted-foreground">{l.description}</span>}
                    </td>
                    <td className="p-2 text-right tabular-nums">
                      {l.quantity}
                      {l.unit && ` ${l.unit}`}
                    </td>
                    <td className="p-2 text-right tabular-nums">{formatEuro(l.unitPriceCents)}</td>
                    <td className="p-2 text-right tabular-nums">{l.discountPercent === '0' ? '' : `${l.discountPercent}%`}</td>
                    <td className="p-2 text-right">{l.vatRate === 0 ? 'Es.' : `${l.vatRate}%`}</td>
                    <td className="p-2 text-right tabular-nums">{s ? formatEuro(l.netCents) : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="ml-auto mt-4 max-w-xs space-y-1 text-sm">
            <div className="flex justify-between">
              <dt>Imponibile</dt>
              <dd className="tabular-nums">{formatEuro(q.taxableCents)}</dd>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <dt>IVA</dt>
              <dd className="tabular-nums">{formatEuro(q.totalCents - q.taxableCents)}</dd>
            </div>
            <div className="flex justify-between border-t pt-1 text-base font-semibold">
              <dt>Totale</dt>
              <dd className="tabular-nums">{formatEuro(q.totalCents)}</dd>
            </div>
          </dl>
          <p className="mt-4 text-sm text-muted-foreground">Valido fino al {day(s?.validUntil ?? q.validUntil)}.</p>
        </Panel>
      )}
    </div>
  )
}
