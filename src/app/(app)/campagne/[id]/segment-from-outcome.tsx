'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { segmentFromOutcome } from '@/features/campaigns/actions'
import type { Outcome } from '@/features/campaigns/report'
import type { ActionResult } from '@/lib/action-result'

/** "Crea un segmento con queste persone": a fixed segment, to write to them again. */
export function SegmentFromOutcome({
  id,
  outcome,
  defaultName,
  create,
}: {
  id: string
  outcome: Outcome | string
  defaultName: string
  /** Another way to make it (the results of an automation); by default, from an outcome of the campaign. */
  create?: (name: string) => Promise<ActionResult<{ id: string }>>
}) {
  const [name, setName] = useState(defaultName)
  const [result, setResult] = useState<{ error: string } | { segmentId: string } | null>(null)
  const [pending, startTransition] = useTransition()
  if (result && 'segmentId' in result)
    return (
      <p role="status" className="text-sm">
        Segmento creato.{' '}
        <Link href={`/segmenti/${result.segmentId}`} className="font-medium underline">
          Aprilo
        </Link>
      </p>
    )
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={e => {
        e.preventDefault()
        startTransition(async () => {
          const r = create ? await create(name) : await segmentFromOutcome(id, outcome as Outcome, name)
          setResult(r.ok ? { segmentId: r.data.id } : { error: r.error })
        })
      }}
    >
      <div className="grid gap-1">
        <Label htmlFor="segment-name">Nome del segmento</Label>
        <Input id="segment-name" value={name} onChange={e => setName(e.target.value)} className="w-64" />
      </div>
      <Button type="submit" variant="outline" disabled={pending}>
        Crea un segmento con queste persone
      </Button>
      {result && 'error' in result && (
        <p role="alert" className="w-full text-sm text-destructive">
          {result.error}
        </p>
      )}
    </form>
  )
}
