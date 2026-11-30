import { guard } from '@/lib/guard'
import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { withUserDb } from '@/db/client'
import { countSegment, listSegments } from '@/features/segments/service'
import { getAppContext } from '@/lib/context'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { EmptyState } from '@/components/layout/empty-state'
import { Plus, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { assistantStateFor } from '@/features/ai/state'
import { can } from '@/features/members/permissions'

export const metadata = { title: 'Segmenti' }

export default async function SegmentsPage() {
  const ctx = await getAppContext()
  guard(ctx, 'segments')
  const rows = await withUserDb(ctx.userId, async tx => {
    const all = await listSegments(tx, ctx.account.id)
    return Promise.all(all.map(async s => ({ ...s, count: await countSegment(tx, ctx.account.id, s.id, ctx.role) })))
  })
  const ai = can(ctx.role, 'segments', 'edit') && (await assistantStateFor({ accountId: ctx.account.id, role: ctx.role })).show
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-6">
      <PageHeader
        help="/guida/segmenti"
        actions={
          <>
            {can(ctx.role, 'segments', 'edit') && (
              <Button nativeButton={false} render={<Link href="/segmenti/nuovo" />}>
                <Plus aria-hidden />
                Nuovo segmento
              </Button>
            )}
            {ai && (
              <Button variant="outline" nativeButton={false} render={<Link href="/segmenti/proposte" />}>
                <Sparkles aria-hidden />
                Proponi dei gruppi
              </Button>
            )}
          </>
        }
        title="Segmenti"
        description={
          <>
            Gruppi di persone o aziende. Un segmento <strong>dinamico</strong> si aggiorna da solo (crealo dai filtri sopra gli elenchi); uno{' '}
            <strong>fisso</strong> contiene chi ci metti tu.
          </>
        }
      />
      <Panel className="p-0">
        {rows.length === 0 && (
          <EmptyState
            title="Ancora nessun segmento."
            text="Parti da un gruppo pronto con “Nuovo segmento”, oppure apri i contatti, scegli i filtri e salva il gruppo come segmento."
          />
        )}
        <ul className="divide-y">
          {rows.map(s => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <Link href={`/segmenti/${s.id}`} className="min-w-0 flex-1 font-medium hover:underline">
                {s.name}
              </Link>
              <Badge variant="secondary">{s.kind === 'dynamic' ? 'Dinamico' : 'Fisso'}</Badge>
              <span className="text-sm text-muted-foreground">
                {s.count === null
                  ? 'Da correggere: usa un campo o un valore che non esiste più'
                  : s.count === 'hidden'
                    ? 'Usa dati che il tuo ruolo non vede: per te il numero non è disponibile.'
                    : `${s.count} ${s.objectType === 'contact' ? (s.count === 1 ? 'persona' : 'persone') : s.count === 1 ? 'azienda' : 'aziende'}`}
              </span>
              <Link
                href={`/${s.objectType === 'contact' ? 'contatti' : 'aziende'}?segmento=${s.id}`}
                className="text-sm font-medium text-primary hover:underline"
              >
                Apri elenco
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  )
}
