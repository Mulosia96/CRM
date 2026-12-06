import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Download } from 'lucide-react'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { Button } from '@/components/ui/button'
import { SeoHistoryChart } from '@/components/seo/history-chart'
import { ScanWaiter, SiteControls } from '@/components/seo/seo-controls'
import { CheckList, ComparisonNote, ScoreBadge, ScorePanel, SiteLink } from '@/components/seo/seo-view'
import { can } from '@/features/members/permissions'
import { seoEmailDraftFor } from '@/features/seo/email'
import { getSiteFor } from '@/features/seo/service'
import { SEO_ERROR_TEXT } from '@/features/seo/texts'
import { getAppContext } from '@/lib/context'
import { formatDate, formatDateTime } from '@/lib/format'
import { guard } from '@/lib/guard'

export const metadata = { title: 'Analisi del sito' }

const TRIGGER = { manual: 'a mano', monthly: 'del mese' } as const

export default async function SeoSitePage({ params, searchParams }: PageProps<'/seo/[id]'>) {
  const ctx = await getAppContext()
  guard(ctx, 'seo')
  const { id } = await params
  const sp = await searchParams
  const scanId = typeof sp.analisi === 'string' ? sp.analisi : undefined
  const svc = { userId: ctx.userId, accountId: ctx.account.id, role: ctx.role }
  const r = await getSiteFor(svc, id, scanId)
  if (!r.ok) notFound()
  const { site, scans, last } = r.data
  const open = scans.find(s => s.status === 'queued' || s.status === 'running')
  const lastFailed = scans[0]?.status === 'failed' ? scans[0] : null
  const canExport = can(ctx.role, 'seo', 'export')
  const draft = canExport ? await seoEmailDraftFor(svc, site.id) : null
  const history = scans
    .filter(s => s.status === 'done' && s.score !== null)
    .reverse()
    .map(s => ({ label: formatDate(s.finishedAt ?? s.createdAt), score: s.score! }))
  const old = scanId && last && last.id !== scans.find(s => s.status === 'done')?.id

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <PageHeader
        title={site.host}
        description={
          <>
            <SiteLink url={last?.finalUrl ?? site.url} host={site.title || site.url} />
            {site.companyId && site.companyName && (
              <>
                {' · '}
                <Link href={`/aziende/${site.companyId}`} className="underline-offset-2 hover:underline">
                  {site.companyName}
                </Link>
              </>
            )}
          </>
        }
        actions={
          canExport && last?.status === 'done' ? (
            <Button size="sm" variant="outline" nativeButton={false} render={<a href={`/seo/${site.id}/pdf${old ? `?analisi=${last.id}` : ''}`} />}>
              <Download aria-hidden />
              Scarica il PDF
            </Button>
          ) : undefined
        }
      />

      <SiteControls
        id={site.id}
        host={site.host}
        monthly={site.monthly}
        busy={!!open}
        canEdit={can(ctx.role, 'seo', 'edit')}
        canDelete={can(ctx.role, 'seo', 'delete')}
        canSend={canExport}
        emailDraft={draft}
      />

      {open && <ScanWaiter scanId={open.id} status={open.status as 'queued' | 'running'} />}
      {lastFailed && !open && (
        <p role="alert" className="rounded-xl border border-destructive/40 bg-card p-3 text-sm">
          L’ultima analisi ({formatDateTime(lastFailed.createdAt)}) non è riuscita:{' '}
          {SEO_ERROR_TEXT[lastFailed.errorCode ?? ''] ?? SEO_ERROR_TEXT.irraggiungibile}
        </p>
      )}

      {last && last.status === 'done' && last.score !== null ? (
        <>
          {old && (
            <p className="text-sm">
              Stai guardando l’analisi del {formatDate(last.finishedAt)}.{' '}
              <Link href={`/seo/${site.id}`} className="underline">
                Torna all’ultima
              </Link>
            </p>
          )}
          <Panel>
            <ScorePanel score={last.score} byGroup={last.byGroup ?? {}} comparison={last.comparison} />
            <p className="mt-3 text-xs text-muted-foreground">
              Analisi del {formatDateTime(last.finishedAt ?? last.createdAt)}:{' '}
              {last.pages.length === 1 ? 'la pagina iniziale' : `${last.pages.length} pagine viste`}
              {last.truncated && ', il sito è grande e l’analisi si è fermata prima di vederlo tutto'}
              {last.pageSpeed ? ', con la velocità misurata da Google' : ''}.
              {site.monthly && site.nextScanOn && ` Prossima analisi automatica: ${formatDate(site.nextScanOn)}.`}
            </p>
            {last.comparison && (
              <div className="mt-2">
                <ComparisonNote comparison={last.comparison} />
              </div>
            )}
          </Panel>
          <CheckList checks={last.checks} />
        </>
      ) : (
        !open && <p className="text-sm text-muted-foreground">Questo sito non ha ancora un’analisi finita.</p>
      )}

      {history.length > 0 && (
        <Panel title="Il punteggio nel tempo">
          {history.length > 1 && <SeoHistoryChart points={history} />}
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Le analisi di {site.host}</caption>
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Data
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Tipo
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Punteggio
                  </th>
                </tr>
              </thead>
              <tbody>
                {scans
                  .filter(s => s.status === 'done' || s.status === 'failed')
                  .map(s => (
                    <tr key={s.id} className="border-b last:border-0">
                      <td className="py-2 pr-3">
                        {s.status === 'done' ? (
                          <Link
                            href={`/seo/${site.id}?analisi=${s.id}`}
                            className="underline-offset-2 hover:underline"
                            aria-current={last?.id === s.id ? 'page' : undefined}
                          >
                            {formatDateTime(s.finishedAt ?? s.createdAt)}
                          </Link>
                        ) : (
                          formatDateTime(s.createdAt)
                        )}
                      </td>
                      <td className="py-2 pr-3 text-muted-foreground">{TRIGGER[s.trigger]}</td>
                      <td className="py-2 pr-3">
                        {s.status === 'done' ? <ScoreBadge score={s.score} /> : <span className="text-destructive">non riuscita</span>}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  )
}
