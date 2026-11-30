'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { askReport } from '@/features/ai/actions'

/** Encodes a proposed report for the address of the builder (?ia=…). */
export function encodeProposal(p: { spec: unknown; understood: string; note: string }): string {
  const bytes = new TextEncoder().encode(JSON.stringify(p))
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** "Chiedi un report" (plan tappa 9, Task 7): a question in words becomes a report in the builder. */
export function AskReport({ compact = false, onDone }: { compact?: boolean; onDone?: () => void }) {
  const router = useRouter()
  const [q, setQ] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  return (
    <form
      className={compact ? 'space-y-2' : 'space-y-2 rounded-xl border bg-card p-4'}
      onSubmit={e => {
        e.preventDefault()
        setError(null)
        start(async () => {
          const r = await askReport(q)
          if (!r.ok) return setError(r.error)
          onDone?.()
          router.push(`/report/nuovo?ia=${encodeProposal(r.data)}`)
        })
      }}
    >
      <Label htmlFor={compact ? 'ask-report-panel' : 'ask-report'} className="flex items-center gap-1.5">
        <Sparkles className="size-4 text-primary" aria-hidden />
        Chiedi un report a parole
      </Label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id={compact ? 'ask-report-panel' : 'ask-report'}
          value={q}
          maxLength={500}
          placeholder="Per esempio: quanto ho venduto a ottobre ai clienti nuovi?"
          onChange={e => setQ(e.target.value)}
          aria-describedby={error ? 'ask-report-error' : undefined}
        />
        <Button type="submit" disabled={pending || !q.trim()}>
          {pending ? 'Sto pensando…' : 'Chiedi'}
        </Button>
      </div>
      {error && (
        <p id="ask-report-error" role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!compact && <p className="text-xs text-muted-foreground">Usa 1 credito IA. Il report si apre qui sotto: puoi cambiarlo prima di salvarlo.</p>}
    </form>
  )
}
