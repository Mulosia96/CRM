'use client'

import { useRouter } from 'next/navigation'
import { useId, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { deletePriceList, savePriceList } from '@/features/products/actions'

type List = { id: string; name: string; companies: number }

/** The price lists of the business (Pro): add, rename, delete. The prices are set on each product. */
export function PriceListsManager({ lists, canDelete }: { lists: List[]; canDelete: boolean }) {
  const id = useId()
  const router = useRouter()
  const [name, setName] = useState('')
  const [names, setNames] = useState<Record<string, string>>(Object.fromEntries(lists.map(l => [l.id, l.name])))
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    startTransition(async () => {
      setError(null)
      const r = await fn()
      if (!r.ok) setError(r.error ?? 'Non è stato possibile salvare')
      else {
        after?.()
        router.refresh()
      }
    })
  return (
    <div className="space-y-4">
      {lists.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {lists.map(l => (
            <li key={l.id} className="flex flex-wrap items-center gap-2 p-2">
              <Label htmlFor={`${id}-${l.id}`} className="sr-only">
                Nome del listino
              </Label>
              <Input
                id={`${id}-${l.id}`}
                className="max-w-64"
                value={names[l.id] ?? l.name}
                onChange={e => setNames({ ...names, [l.id]: e.target.value })}
                maxLength={80}
              />
              <span className="text-sm text-muted-foreground">
                {l.companies === 1 ? '1 azienda' : `${l.companies.toLocaleString('it-IT')} aziende`}
              </span>
              <span className="ms-auto flex gap-2">
                {names[l.id] !== l.name && (
                  <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => savePriceList(l.id, names[l.id] ?? ''))}>
                    Salva il nome
                  </Button>
                )}
                {canDelete && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => {
                      const who = l.companies > 0 ? ` Le ${l.companies} aziende che lo usano tornano ai prezzi normali.` : ''
                      if (confirm(`Eliminare il listino ${l.name}?${who} I preventivi già fatti non cambiano.`)) run(() => deletePriceList(l.id))
                    }}
                  >
                    Elimina
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={e => {
          e.preventDefault()
          run(() => savePriceList(null, name), () => setName(''))
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-new`}>Nuovo listino</Label>
          <Input id={`${id}-new`} value={name} onChange={e => setName(e.target.value)} placeholder="Per esempio “Rivenditori”" maxLength={80} className="w-64" />
        </div>
        <Button type="submit" disabled={pending || !name.trim()}>
          Aggiungi
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
