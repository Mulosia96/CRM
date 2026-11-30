import Link from 'next/link'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { listAccounts } from '@/features/admin/service'
import { STATUS_LABEL, date, ofLimit, usd } from './labels'

export const metadata = { title: 'Account' }

/** Every account: business, owner, plan, state, contacts, emails of the month, created, last sign in. */
export default async function PanelAccountsPage({ searchParams }: PageProps<'/pannello'>) {
  const { stato, limiti } = await searchParams
  const status = typeof stato === 'string' && stato in STATUS_LABEL ? stato : undefined
  const rows = await listAccounts({ status, near: limiti === '1' })
  const aiCost = rows.reduce((t, r) => t + r.aiCostMicroUsd, 0)
  return (
    <>
      <PageHeader
        title="Account"
        description={`${rows.length} account${status || limiti ? ' con questi filtri' : ''}. Costo stimato dell’IA questo mese: ${usd(aiCost)}.`}
      />
      <form className="flex flex-wrap items-end gap-3 text-sm" method="get">
        <label className="space-y-1">
          <span className="block">Stato</span>
          <select name="stato" defaultValue={status ?? ''} className="h-9 rounded-lg border border-input bg-card px-2">
            <option value="">Tutti</option>
            {Object.entries(STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className="flex h-9 items-center gap-2">
          <input type="checkbox" name="limiti" value="1" defaultChecked={limiti === '1'} className="accent-primary" />
          Vicini ai limiti
        </label>
        <button type="submit" className="h-9 rounded-lg border px-3 hover:bg-muted">
          Filtra
        </button>
      </form>
      <Panel className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="text-left text-muted-foreground">
            <tr className="border-b">
              <th className="p-3 font-medium">Attività</th>
              <th className="p-3 font-medium">Titolare</th>
              <th className="p-3 font-medium">Piano</th>
              <th className="p-3 font-medium">Stato</th>
              <th className="p-3 font-medium">Contatti</th>
              <th className="p-3 font-medium">Email del mese</th>
              <th className="p-3 font-medium">Crediti IA</th>
              <th className="p-3 font-medium">Creato</th>
              <th className="p-3 font-medium">Ultimo accesso</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="p-3">
                  <Link href={`/pannello/account/${r.id}`} className="font-medium text-primary underline-offset-4 hover:underline">
                    {r.name}
                  </Link>
                </td>
                <td className="p-3">{r.ownerEmail ?? '—'}</td>
                <td className="p-3">{r.planKey === 'pro' ? 'Pro' : 'Base'}</td>
                <td className="p-3">{STATUS_LABEL[r.status]}</td>
                <td className="p-3 tabular-nums">{ofLimit(r.contacts, r.limits.contacts)}</td>
                <td className="p-3 tabular-nums">{ofLimit(r.emailsMonth, r.limits.emailsMonth)}</td>
                <td className="p-3 tabular-nums">
                  {ofLimit(r.aiCredits, r.limits.aiCredits)}
                  {r.aiCostMicroUsd > 0 && <span className="block text-xs text-muted-foreground">{usd(r.aiCostMicroUsd)}</span>}
                </td>
                <td className="p-3">{date(r.createdAt)}</td>
                <td className="p-3">{date(r.lastSignInAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </>
  )
}
