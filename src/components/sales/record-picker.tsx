'use client'

import { useEffect, useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export type Picked = { id: string; label: string }

/** Search a person or a company by name and pick one (or none). */
export function RecordPicker({
  label,
  placeholder,
  value,
  onChange,
  find,
}: {
  label: string
  placeholder: string
  value: Picked | null
  onChange: (v: Picked | null) => void
  find: (q: string) => Promise<Picked[]>
}) {
  const id = useId()
  const [q, setQ] = useState('')
  const [matches, setMatches] = useState<Picked[]>([])
  useEffect(() => {
    if (q.trim().length < 2) return
    const t = setTimeout(async () => setMatches(await find(q)), 200)
    return () => clearTimeout(t)
  }, [q, find])
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {value ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border bg-card p-2 text-sm">
          <span className="truncate">{value.label}</span>
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
            Cambia
          </Button>
        </div>
      ) : (
        <>
          <Input id={id} placeholder={placeholder} value={q} onChange={e => setQ(e.target.value)} autoComplete="off" />
          {q.trim().length >= 2 && (
            <ul className="divide-y overflow-hidden rounded-xl border bg-card" aria-label={`Risultati per ${label.toLowerCase()}`}>
              {matches.length === 0 && <li className="p-2 text-sm text-muted-foreground">Nessun risultato.</li>}
              {matches.map(m => (
                <li key={m.id}>
                  <button
                    type="button"
                    className="w-full p-2 text-left text-sm hover:bg-muted"
                    onClick={() => {
                      onChange(m)
                      setQ('')
                      setMatches([])
                    }}
                  >
                    {m.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
