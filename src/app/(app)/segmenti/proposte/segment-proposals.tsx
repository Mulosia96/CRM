'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { proposeSegments, saveProposedSegments } from '@/features/ai/actions'
import type { SegmentProposal } from '@/features/ai/tasks/segments'

export function SegmentProposals() {
  const router = useRouter()
  const [groups, setGroups] = useState<SegmentProposal[] | null>(null)
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  return (
    <div className="space-y-4">
      <div className="space-y-2 rounded-xl border bg-card p-4">
        <p className="text-sm text-muted-foreground">Usa 3 crediti IA. I gruppi vuoti o con filtri che il CRM non accetta non vengono mostrati.</p>
        <Button
          disabled={pending}
          onClick={() => {
            setError(null)
            start(async () => {
              const r = await proposeSegments()
              if (!r.ok) return setError(r.error)
              setGroups(r.data)
              setPicked(new Set(r.data.map((_, i) => i)))
            })
          }}
        >
          <Sparkles aria-hidden />
          {pending && !groups ? 'Sto pensando…' : groups ? 'Proponi altri gruppi' : 'Proponi dei gruppi'}
        </Button>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
      {groups && (
        <form
          aria-labelledby="proposals-title"
          className="space-y-3"
          onSubmit={e => {
            e.preventDefault()
            setError(null)
            start(async () => {
              const r = await saveProposedSegments(groups.filter((_, i) => picked.has(i)).map(g => ({ name: g.name, definition: g.definition })))
              if (!r.ok) return setError(r.error)
              router.push('/segmenti')
            })
          }}
        >
          <h2 id="proposals-title" className="text-lg font-semibold">
            Scegli i gruppi da salvare
          </h2>
          <ul className="space-y-2">
            {groups.map((g, i) => (
              <li key={i} className="flex gap-3 rounded-xl border bg-card p-4">
                <Checkbox
                  id={`proposal-${i}`}
                  checked={picked.has(i)}
                  onCheckedChange={v =>
                    setPicked(p => {
                      const next = new Set(p)
                      if (v) next.add(i)
                      else next.delete(i)
                      return next
                    })
                  }
                  aria-describedby={`proposal-${i}-text`}
                />
                <div className="min-w-0 space-y-1">
                  <label htmlFor={`proposal-${i}`} className="font-medium">
                    {g.name} <span className="font-normal text-muted-foreground tabular-nums">· {g.count === 1 ? '1 persona' : `${g.count} persone`}</span>
                  </label>
                  <p id={`proposal-${i}-text`} className="text-sm">
                    {g.explanation}
                  </p>
                  <p className="text-xs text-muted-foreground">Filtro: {g.summary}</p>
                </div>
              </li>
            ))}
          </ul>
          <Button type="submit" disabled={pending || picked.size === 0}>
            {picked.size === 1 ? 'Salva 1 segmento' : `Salva ${picked.size} segmenti`}
          </Button>
        </form>
      )}
    </div>
  )
}
