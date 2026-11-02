import { guard } from '@/lib/guard'
import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { withUserDb } from '@/db/client'
import { countSegment, listSegments } from '@/features/segments/service'
import { getAppContext } from '@/lib/context'
import { NewStaticSegment } from './new-static-segment'

export const metadata = { title: 'Segmenti' }

export default async function SegmentsPage() {
  const ctx = await getAppContext()
  guard(ctx, 'segments')
  const rows = await withUserDb(ctx.userId, async tx => {
    const all = await listSegments(tx, ctx.account.id)
    return Promise.all(all.map(async s => ({ ...s, count: await countSegment(tx, ctx.account.id, s.id, ctx.role) })))
  })
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <div>
        <h1 className="text-2xl font-semibold">Segmenti</h1>
        <p className="text-muted-foreground">
          Gruppi di persone o aziende. Un segmento <strong>dinamico</strong> si aggiorna da solo (crealo dai filtri sopra gli elenchi); uno{' '}
          <strong>fisso</strong> contiene chi ci metti tu.
        </p>
      </div>
      <ul className="divide-y rounded-md border">
        {rows.length === 0 && <li className="p-3 text-sm text-muted-foreground">Ancora nessun segmento.</li>}
        {rows.map(s => (
          <li key={s.id} className="flex flex-wrap items-center gap-3 p-3">
            <Link href={`/segmenti/${s.id}`} className="min-w-0 flex-1 font-medium hover:underline">
              {s.name}
            </Link>
            <Badge variant="secondary">{s.kind === 'dynamic' ? 'Dinamico' : 'Fisso'}</Badge>
            <span className="text-sm text-muted-foreground">
              {s.count === null
                ? 'Da correggere: usa un campo o un valore che non esiste più'
                : `${s.count} ${s.objectType === 'contact' ? (s.count === 1 ? 'persona' : 'persone') : s.count === 1 ? 'azienda' : 'aziende'}`}
            </span>
            <Link href={`/${s.objectType === 'contact' ? 'contatti' : 'aziende'}?segmento=${s.id}`} className="text-sm underline">
              Apri elenco
            </Link>
          </li>
        ))}
      </ul>
      <NewStaticSegment />
    </div>
  )
}
