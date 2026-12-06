import Link from 'next/link'
import { EmptyState } from '@/components/layout/empty-state'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { NewAnalysisForm } from '@/components/seo/seo-controls'
import { ScoreBadge, Trend } from '@/components/seo/seo-view'
import { planOf } from '@/features/billing/limits'
import { can } from '@/features/members/permissions'
import { listSitesFor } from '@/features/seo/service'
import { getAppContext } from '@/lib/context'
import { formatDate } from '@/lib/format'
import { guard } from '@/lib/guard'

export const metadata = { title: 'Analisi SEO' }

export default async function SeoPage() {
  const ctx = await getAppContext()
  guard(ctx, 'seo')
  const svc = { userId: ctx.userId, accountId: ctx.account.id, role: ctx.role }
  const r = await listSitesFor(svc)
  const sites = r.ok ? r.data : []
  const canEdit = can(ctx.role, 'seo', 'edit')
  const plan = await planOf(ctx.account.id)
  const limit = plan?.limits.seoSites ?? null

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <PageHeader
        title="Analisi SEO"
        description="Il punteggio di un sito, il tuo o quello di un cliente, con i problemi in ordine di importanza e come si risolvono. I siti seguiti si rianalizzano ogni mese."
      />

      {canEdit && (
        <Panel title="Nuova analisi">
          <NewAnalysisForm />
          <p className="mt-2 text-xs text-muted-foreground">
            Il CRM guarda la pagina iniziale e fino a 50 pagine del sito, con calma, una alla volta.
            {limit !== null && limit !== undefined && ` Il piano ${plan?.planName} segue fino a ${limit} siti (ora ${sites.length}).`}
          </p>
        </Panel>
      )}

      <Panel title="Siti seguiti">
        {sites.length === 0 ? (
          <EmptyState
            title="Ancora nessun sito"
            text={
              canEdit
                ? 'Scrivi qui sopra l’indirizzo del tuo sito o di quello di un cliente. Puoi anche partire dalla scheda di un’azienda che ha un sito.'
                : 'Qui compaiono i siti analizzati dal tuo team.'
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Siti seguiti, dal punteggio più basso</caption>
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Sito
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Azienda
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Punteggio
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Rispetto a prima
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Ultima analisi
                  </th>
                </tr>
              </thead>
              <tbody>
                {sites.map(s => (
                  <tr key={s.id} className="border-b last:border-0">
                    <td className="py-2 pr-3">
                      <Link href={`/seo/${s.id}`} className="font-medium underline-offset-2 hover:underline">
                        {s.host}
                      </Link>
                      {s.title && <span className="block max-w-xs truncate text-xs text-muted-foreground">{s.title}</span>}
                    </td>
                    <td className="py-2 pr-3">
                      {s.companyId && s.companyName ? (
                        <Link href={`/aziende/${s.companyId}`} className="underline-offset-2 hover:underline">
                          {s.companyName}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      <ScoreBadge score={s.lastScore} />
                    </td>
                    <td className="py-2 pr-3">
                      <Trend now={s.lastScore} before={s.previousScore} />
                    </td>
                    <td className="py-2 pr-3 text-muted-foreground">
                      {s.open ? 'In corso…' : s.lastScannedAt ? formatDate(s.lastScannedAt) : '—'}
                      {!s.monthly && <span className="block text-xs">non si ripete da sola</span>}
                    </td>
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
