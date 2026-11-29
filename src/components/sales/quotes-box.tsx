import Link from 'next/link'
import { QUOTE_STATUS_LABEL, type QuoteListRow } from '@/features/sales/quotes'
import { formatEuro } from '@/lib/money'
import { NewQuoteButton } from './quote-controls'

/** "Preventivi" box on a deal, person or company page. */
export function QuotesBox({ quotes, newLink }: { quotes: QuoteListRow[]; newLink?: { dealId?: string; contactId?: string; companyId?: string } }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">Preventivi{quotes.length > 0 && ` (${quotes.length})`}</h2>
        {newLink && <NewQuoteButton link={newLink} variant="ghost" />}
      </div>
      <ul className="divide-y overflow-hidden rounded-xl border bg-card text-sm">
        {quotes.length === 0 && <li className="p-2 text-muted-foreground">Nessun preventivo.</li>}
        {quotes.map(q => (
          <li key={q.id}>
            <Link href={`/trattative/preventivi/${q.id}`} className="flex justify-between gap-2 p-2 hover:bg-muted/50">
              <span className="min-w-0">
                <span className="block truncate font-medium">
                  {q.number ? `N. ${q.number}` : 'Bozza'}
                  {q.title && ` · ${q.title}`}
                </span>
                <span className="text-muted-foreground">{QUOTE_STATUS_LABEL[q.status]}</span>
              </span>
              <span className="shrink-0 tabular-nums">{formatEuro(q.totalCents)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
