import { guard } from '@/lib/guard'
import { can } from '@/features/members/permissions'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { withUserDb } from '@/db/client'
import { listCustomFields } from '@/features/custom-fields/service'
import { fieldCatalog } from '@/features/segments/fields'
import { countSegment, listSegments, staticMembers } from '@/features/segments/service'
import { isGroup, OP_LABEL, type FilterGroup } from '@/features/segments/types'
import { listTags } from '@/features/tags/service'
import { getAppContext } from '@/lib/context'
import { SegmentActions } from './segment-actions'
import { StaticMembers } from './static-members'
import { PageHeader } from '@/components/layout/page-header'
import { LinkedTo } from '@/components/links/linked-to'
import { linksOf, usedInLines } from '@/features/links/service'

const UUID = /^[0-9a-f-]{36}$/i

function describeGroup(g: FilterGroup, label: (field: string) => string, valueLabel: (v: unknown) => string): string {
  if (g.conditions.length === 0) return 'tutti'
  const parts = g.conditions.map(c =>
    isGroup(c)
      ? `(${describeGroup(c, label, valueLabel)})`
      : `${label(c.field)} ${OP_LABEL[c.op]}${c.value !== undefined && c.value !== '' ? ` ${valueLabel(c.value)}` : ''}`,
  )
  return parts.join(g.match === 'all' ? ' e ' : ' oppure ')
}

export default async function SegmentPage({ params }: PageProps<'/segmenti/[id]'>) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const ctx = await getAppContext()
  guard(ctx, 'segments')
  const data = await withUserDb(ctx.userId, async tx => {
    const segs = await listSegments(tx, ctx.account.id)
    const seg = segs.find(s => s.id === id)
    if (!seg) return null
    const defs = await listCustomFields(tx, ctx.account.id, seg.objectType)
    const tags = await listTags(tx, ctx.account.id)
    const members = seg.kind === 'static' ? await staticMembers(tx, ctx.account.id, id, seg.objectType) : null
    const links = await linksOf(tx, { accountId: ctx.account.id, role: ctx.role, modules: ctx.account.modules }, 'segment', id)
    return { seg, segs, defs, tags, members, links, count: await countSegment(tx, ctx.account.id, id, ctx.role) }
  })
  if (!data) notFound()
  const { seg, segs, defs, tags, count, members, links } = data
  const catalog = fieldCatalog(seg.objectType, defs)
  const names = new Map<string, string>([...tags.map(t => [t.id, t.name] as const), ...segs.map(s => [s.id, s.name] as const)])
  const label = (f: string) => catalog.find(c => c.field === f)?.label ?? f
  const valueLabel = (v: unknown) => (Array.isArray(v) ? v.map(x => names.get(String(x)) ?? String(x)).join(' e ') : (names.get(String(v)) ?? String(v)))
  const listHref = `/${seg.objectType === 'contact' ? 'contatti' : 'aziende'}?segmento=${seg.id}`

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-6">
      <PageHeader back={{ href: '/segmenti', label: 'Tutti i segmenti' }} title={seg.name} />
      <p>
        {seg.kind === 'dynamic' ? 'Segmento dinamico: si aggiorna da solo.' : 'Segmento fisso: contiene chi ci aggiungi tu.'}{' '}
        {count === null ? (
          <strong>Da correggere: usa un campo personalizzato o un valore che non esiste più. Eliminalo e ricrealo dai filtri.</strong>
        ) : count === 'hidden' ? (
          <span className="text-muted-foreground">
            Usa dati che il tuo ruolo non vede: per te il numero non è disponibile. Il segmento funziona per chi può vederli.
          </span>
        ) : (
          <>
            <strong>{count}</strong> {seg.objectType === 'contact' ? 'persone' : 'aziende'} ora.
          </>
        )}
      </p>
      {seg.kind === 'dynamic' && seg.definition && (
        <p className="rounded-md bg-muted p-3 text-sm">Chi entra: {describeGroup(seg.definition, label, valueLabel)}</p>
      )}
      <Link href={listHref} className="inline-block underline">
        Apri l’elenco del segmento
      </Link>
      {members && (
        <StaticMembers
          segmentId={seg.id}
          objectType={seg.objectType}
          members={members.rows}
          total={members.total}
          canEdit={can(ctx.role, 'segments', 'edit')}
        />
      )}
      <LinkedTo groups={links} empty="Nessuna campagna, lista o automazione usa questo segmento." />
      {(can(ctx.role, 'segments', 'edit') || can(ctx.role, 'segments', 'delete')) && (
        <SegmentActions
          usedIn={usedInLines(links)}
          id={seg.id}
          name={seg.name}
          canRename={can(ctx.role, 'segments', 'edit')}
          canDelete={can(ctx.role, 'segments', 'delete') && count !== 'hidden'}
        />
      )}
    </div>
  )
}
