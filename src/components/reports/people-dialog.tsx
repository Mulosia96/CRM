'use client'

import Link from 'next/link'
import { useEffect, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { reportPeople, segmentFromReport } from '@/features/reports/actions'
import type { EntityPerson } from '@/features/reports/service'
import type { ReportSpec } from '@/features/reports/spec'

/** From a bar, a slice or a cell to the people behind it, with "Crea un segmento con queste persone". */
export function PeopleDialog({
  spec,
  keys,
  label,
  period,
  canMakeSegment,
  onClose,
}: {
  spec: ReportSpec
  keys: (string | null)[] | null
  label: string
  period?: ReportSpec['period']
  canMakeSegment: boolean
  onClose: () => void
}) {
  const [data, setData] = useState<{ entity: 'contact' | 'company'; people: EntityPerson[]; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState(label)
  const [saved, setSaved] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    if (!keys) return
    let live = true
    reportPeople(spec, keys, period).then(r => {
      if (!live) return
      if (r.ok) setData(r.data)
      else setError(r.error)
    })
    return () => {
      live = false
    }
  }, [spec, keys, period])

  const base = data?.entity === 'company' ? '/aziende' : '/contatti'
  return (
    <Dialog open={keys !== null} onOpenChange={o => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>
            {data
              ? `${data.total.toLocaleString('it-IT')} ${data.entity === 'company' ? (data.total === 1 ? 'azienda' : 'aziende') : data.total === 1 ? 'persona' : 'persone'} dietro questo numero.`
              : 'Cerco le persone dietro questo numero…'}
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {data && (
          <ul className="max-h-72 divide-y overflow-auto rounded-lg border text-sm">
            {data.people.length === 0 && <li className="px-3 py-2 text-muted-foreground">Nessuno qui.</li>}
            {data.people.map(p => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <Link href={`${base}/${p.id}`} className="min-w-0 truncate font-medium hover:underline">
                  {p.name}
                </Link>
                {p.detail && <span className="truncate text-muted-foreground">{p.detail}</span>}
              </li>
            ))}
            {data.total > data.people.length && <li className="px-3 py-2 text-muted-foreground">e altre {data.total - data.people.length}</li>}
          </ul>
        )}
        {data && data.total > 0 && canMakeSegment && (
          <form
            className="grid gap-2"
            onSubmit={e => {
              e.preventDefault()
              startTransition(async () => {
                const r = await segmentFromReport(spec, keys!, name, period)
                if (r.ok) setSaved(r.data.id)
                else setError(r.error)
              })
            }}
          >
            <Label htmlFor="report-segment-name">Nome del segmento</Label>
            <div className="flex gap-2">
              <Input id="report-segment-name" value={name} onChange={e => setName(e.target.value)} maxLength={80} />
              <Button type="submit" variant="outline" disabled={pending}>
                Crea un segmento con queste persone
              </Button>
            </div>
            {saved && (
              <p role="status" className="text-sm">
                Segmento creato.{' '}
                <Link href={`/segmenti/${saved}`} className="font-medium text-primary hover:underline">
                  Aprilo
                </Link>
              </p>
            )}
          </form>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Chiudi
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
