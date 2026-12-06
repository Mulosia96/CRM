import Link from 'next/link'
import type { SiteRow } from '@/features/seo/service'
import { formatDate } from '@/lib/format'
import { NewAnalysisForm } from './seo-controls'
import { ScoreBadge, Trend } from './seo-view'

/** "Sito" box on a company page (tappa 15, Task 5): the last score of its site, or the button to analyse it. */
export function CompanySiteBox({ companyId, website, site, canEdit }: { companyId: string; website: string | null; site: SiteRow | null; canEdit: boolean }) {
  return (
    <section className="space-y-2" aria-labelledby={`site-${companyId}`}>
      <h2 id={`site-${companyId}`} className="font-medium">
        Sito
      </h2>
      <div className="space-y-2 rounded-xl border bg-card p-3 text-sm">
        {site ? (
          <>
            <p className="flex flex-wrap items-baseline justify-between gap-2">
              <Link href={`/seo/${site.id}`} className="font-medium underline-offset-2 hover:underline">
                {site.host}
              </Link>
              <span className="flex items-baseline gap-2">
                <ScoreBadge score={site.lastScore} />
                <Trend now={site.lastScore} before={site.previousScore} />
              </span>
            </p>
            <p className="text-muted-foreground">
              {site.open ? 'Analisi in corso…' : site.lastScannedAt ? `Analizzato il ${formatDate(site.lastScannedAt)}` : 'Analisi in coda'}
            </p>
            <Link href={`/seo/${site.id}`} className="text-sm underline">
              Apri l’analisi
            </Link>
          </>
        ) : canEdit ? (
          <>
            <p className="text-muted-foreground">
              {website ? 'Guarda come sta il sito di questa azienda: punteggio, problemi e come si risolvono.' : 'Scrivi l’indirizzo del sito per analizzarlo.'}
            </p>
            <NewAnalysisForm companyId={companyId} defaultUrl={website ?? ''} compact />
          </>
        ) : (
          <p className="text-muted-foreground">Il sito di questa azienda non è ancora stato analizzato.</p>
        )}
      </div>
    </section>
  )
}
