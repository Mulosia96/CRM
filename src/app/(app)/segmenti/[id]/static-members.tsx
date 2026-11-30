'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useId, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { addToStaticSegment, findSegmentCandidates, removeFromStaticSegment } from '@/features/segments/actions'
import type { MemberRow } from '@/features/segments/service'

/**
 * The people (or companies) of a static segment: "Togli" on each, and "Aggiungi" with a search among those already
 * in the CRM, more than one at a time (plan tappa 10, Task 6). Nothing new is created from here.
 */
export function StaticMembers({
  segmentId,
  objectType,
  members,
  total,
  canEdit,
}: {
  segmentId: string
  objectType: 'contact' | 'company'
  members: MemberRow[]
  total: number
  canEdit: boolean
}) {
  const id = useId()
  const router = useRouter()
  const [q, setQ] = useState('')
  const [found, setFound] = useState<MemberRow[]>([])
  const [picked, setPicked] = useState<Map<string, MemberRow>>(new Map())
  const [status, setStatus] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const person = objectType === 'contact'
  const href = (r: MemberRow) => `/${person ? 'contatti' : 'aziende'}/${r.id}`

  useEffect(() => {
    const t = setTimeout(async () => setFound(q.trim().length >= 2 ? await findSegmentCandidates(segmentId, q) : []), 200)
    return () => clearTimeout(t)
  }, [q, segmentId])

  const toggle = (r: MemberRow) => {
    const next = new Map(picked)
    if (next.has(r.id)) next.delete(r.id)
    else next.set(r.id, r)
    setPicked(next)
  }

  return (
    <div className="space-y-4">
      {canEdit && (
        <section className="space-y-2 rounded-xl border bg-card p-4" aria-labelledby={`${id}-add`}>
          <h2 id={`${id}-add`} className="font-semibold">
            Aggiungi
          </h2>
          <Label htmlFor={`${id}-q`}>{person ? 'Cerca per nome, email o telefono' : 'Cerca per nome o partita IVA'}</Label>
          <Input id={`${id}-q`} value={q} onChange={e => setQ(e.target.value)} autoComplete="off" placeholder="Almeno 2 lettere" />
          {q.trim().length >= 2 && found.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Nessun risultato, oppure sono già tutti nel segmento. Per aggiungere {person ? 'una persona nuova' : 'un’azienda nuova'} creala prima dall’elenco.
            </p>
          )}
          {found.length > 0 && (
            <ul className="max-h-72 divide-y overflow-auto rounded-lg border" aria-label="Risultati">
              {found.map(r => (
                <li key={r.id}>
                  <label className="flex cursor-pointer items-center gap-3 p-2 text-sm hover:bg-muted/50">
                    <Checkbox checked={picked.has(r.id)} onCheckedChange={() => toggle(r)} aria-label={`Scegli ${r.label}`} />
                    <span className="min-w-0 flex-1 truncate">
                      {r.label}
                      {r.detail && <span className="text-muted-foreground"> · {r.detail}</span>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {picked.size > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm">
                Scelti: {[...picked.values()].map(r => r.label).join(', ')}
              </span>
              <Button
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const r = await addToStaticSegment(segmentId, [...picked.keys()])
                    if (!r.ok) return setStatus(r.error)
                    setStatus(r.data.added === 1 ? 'Aggiunto 1.' : `Aggiunti ${r.data.added}.`)
                    setPicked(new Map())
                    setQ('')
                    router.refresh()
                  })
                }
              >
                Aggiungi {picked.size === 1 ? '1' : picked.size} al segmento
              </Button>
            </div>
          )}
          {status && (
            <p role="status" className="text-sm">
              {status}
            </p>
          )}
        </section>
      )}
      <section className="space-y-2" aria-labelledby={`${id}-list`}>
        <h2 id={`${id}-list`} className="font-semibold">
          Nel segmento
        </h2>
        {members.length === 0 ? (
          <p className="text-sm text-muted-foreground">Ancora nessuno: cercali qui sopra, oppure selezionali negli elenchi.</p>
        ) : (
          <ul className="divide-y rounded-xl border bg-card">
            {members.map(r => (
              <li key={r.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <Link href={href(r)} className="min-w-0 flex-1 truncate font-medium hover:underline">
                  {r.label}
                  {r.detail && <span className="font-normal text-muted-foreground"> · {r.detail}</span>}
                </Link>
                {canEdit && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() =>
                      startTransition(async () => {
                        const res = await removeFromStaticSegment(segmentId, [r.id])
                        setStatus(res.ok ? `${r.label}: tolto dal segmento.` : res.error)
                        router.refresh()
                      })
                    }
                  >
                    Togli<span className="sr-only"> {r.label}</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {total > members.length && <p className="text-sm text-muted-foreground">Qui ne vedi {members.length} su {total}: tutti sono nell’elenco del segmento.</p>}
      </section>
    </div>
  )
}
