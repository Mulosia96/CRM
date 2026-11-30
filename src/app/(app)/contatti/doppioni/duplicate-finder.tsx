'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { findDuplicates } from '@/features/ai/actions'
import type { DuplicateGroup } from '@/features/ai/tasks/duplicates'
import { mergeContacts } from '@/features/contacts/actions'

const MATCHED: Record<DuplicateGroup['matchedOn'], string> = { email: 'Stessa email', phone: 'Stesso telefono', name: 'Stesso nome' }

export function DuplicateFinder() {
  const [result, setResult] = useState<{ groups: DuplicateGroup[]; checked: number } | null>(null)
  const [done, setDone] = useState<Record<string, 'merged' | 'skipped'>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const merge = (g: DuplicateGroup) => {
    if (!confirm('Unire questi contatti? Resta il più vecchio, gli altri vanno nel cestino. Potrai annullare dal cestino.')) return
    setError(null)
    setBusy(g.key)
    start(async () => {
      for (const m of g.members) {
        if (m.id === g.keepId) continue
        const r = await mergeContacts(g.keepId, m.id)
        if (!r.ok) {
          setBusy(null)
          return setError(r.error)
        }
      }
      setDone(d => ({ ...d, [g.key]: 'merged' }))
      setBusy(null)
    })
  }

  const open = result?.groups.filter(g => !done[g.key]) ?? []
  return (
    <div className="space-y-4">
      <div className="space-y-2 rounded-xl border bg-card p-4">
        <p className="text-sm text-muted-foreground">Guardo al massimo 60 gruppi alla volta. Usa 1 credito IA ogni 20 gruppi.</p>
        <Button
          disabled={pending}
          onClick={() => {
            setError(null)
            start(async () => {
              const r = await findDuplicates()
              if (!r.ok) return setError(r.error)
              setDone({})
              setResult(r.data)
            })
          }}
        >
          <Sparkles aria-hidden />
          {pending && !busy ? 'Sto cercando…' : result ? 'Cerca di nuovo' : 'Cerca i doppioni'}
        </Button>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
      {result && (
        <section aria-labelledby="dup-result" className="space-y-3">
          <h2 id="dup-result" className="text-lg font-semibold" aria-live="polite">
            {result.checked === 0
              ? 'Non ho trovato possibili doppioni'
              : open.length === 0
                ? 'Nessun altro doppione da controllare'
                : open.length === 1
                  ? '1 gruppo sembra la stessa persona'
                  : `${open.length} gruppi sembrano la stessa persona`}
          </h2>
          {Object.values(done).includes('merged') && (
            <p className="text-sm text-muted-foreground">
              Unioni fatte: {Object.values(done).filter(v => v === 'merged').length}. Per annullarne una vai nel <Link href="/cestino" className="text-primary underline underline-offset-4">cestino</Link>.
            </p>
          )}
          <ul className="space-y-3">
            {open.map(g => (
              <li key={g.key} className="space-y-3 rounded-xl border bg-card p-4">
                <p className="text-sm">
                  <span className="font-medium">{MATCHED[g.matchedOn]}.</span> {g.reason}
                </p>
                <ul className="space-y-1 text-sm">
                  {g.members.map(m => (
                    <li key={m.id}>
                      <Link href={`/contatti/${m.id}`} className="font-medium text-primary underline-offset-4 hover:underline">
                        {m.name || 'Contatto senza nome'}
                      </Link>
                      <span className="text-muted-foreground"> {[m.email, m.phone, m.city].filter(Boolean).join(' · ')}</span>
                      {m.id === g.keepId && <span className="ml-2 text-xs text-muted-foreground">(resta questo)</span>}
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" disabled={pending} onClick={() => merge(g)}>
                    {busy === g.key ? 'Sto unendo…' : 'Unisci'}
                  </Button>
                  <Button size="sm" variant="outline" disabled={pending} onClick={() => setDone(d => ({ ...d, [g.key]: 'skipped' }))}>
                    Non sono la stessa persona
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
