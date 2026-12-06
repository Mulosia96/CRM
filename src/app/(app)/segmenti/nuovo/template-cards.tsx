'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useId, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { countTemplate, saveTemplate } from '@/features/segments/actions'
import type { SegmentCount } from '@/features/segments/service'
import { templateByKey, type TemplateParam, type TemplateValues } from '@/features/segments/templates'
import type { ObjectType } from '@/features/segments/types'
import { STAGE_LABEL, STAGES } from '@/features/stages/stages'

export type TemplateCard = {
  key: string
  title: string
  description: string
  params: TemplateParam[]
  values: TemplateValues
  name: string
  count: number
  objectType: ObjectType
}

const selectClass = 'h-9 w-full rounded-lg border border-input bg-card px-2 text-sm'

function countText(n: SegmentCount | undefined, objectType: ObjectType): string {
  if (n === undefined) return 'Conto…'
  if (n === null) return 'Controlla i valori'
  if (n === 'hidden') return 'Usa dati che il tuo ruolo non vede'
  const one = objectType === 'contact' ? 'persona' : 'azienda'
  const many = objectType === 'contact' ? 'persone' : 'aziende'
  return `${n.toLocaleString('it-IT')} ${n === 1 ? one : many} ora`
}

function Card({ card, products }: { card: TemplateCard; products: { id: string; name: string }[] }) {
  const id = useId()
  const router = useRouter()
  const [values, setValues] = useState<TemplateValues>(card.values)
  const [name, setName] = useState(card.name)
  const [named, setNamed] = useState(false)
  const [count, setCount] = useState<SegmentCount | undefined>(card.count)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const first = values === card.values

  useEffect(() => {
    if (first) return
    const t = setTimeout(async () => setCount(await countTemplate(card.key, values)), 300)
    return () => clearTimeout(t)
  }, [values, card.key, first])

  const set = (key: string, v: string | number) => {
    setCount(undefined)
    const next = { ...values, [key]: v }
    setValues(next)
    if (!named) {
      const p = products.find(x => x.id === next.product)
      setName(card.key === 'bought_product' && p ? `Hanno comprato ${p.name}` : (templateByKey(card.key)?.name(next) ?? card.name))
    }
  }

  return (
    <li className="space-y-3 rounded-xl border bg-card p-4">
      <div>
        <h2 className="font-semibold">{card.title}</h2>
        <p className="text-sm text-muted-foreground">{card.description}</p>
      </div>
      {card.params.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {card.params.map(p => (
            <div key={p.key} className="space-y-1.5">
              <Label htmlFor={`${id}-${p.key}`}>{p.label}</Label>
              {p.kind === 'number' ? (
                <div className="flex items-center gap-2">
                  <Input
                    id={`${id}-${p.key}`}
                    type="number"
                    min={p.min}
                    max={p.max}
                    value={values[p.key]}
                    onChange={e => set(p.key, e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-32"
                  />
                  {p.suffix && <span className="text-sm text-muted-foreground">{p.suffix}</span>}
                </div>
              ) : p.kind === 'stage' ? (
                <select id={`${id}-${p.key}`} className={selectClass} value={String(values[p.key])} onChange={e => set(p.key, e.target.value)}>
                  {STAGES.map(s => (
                    <option key={s} value={s}>
                      {STAGE_LABEL[s]}
                    </option>
                  ))}
                </select>
              ) : p.kind === 'product' ? (
                <select id={`${id}-${p.key}`} className={selectClass} value={String(values[p.key])} onChange={e => set(p.key, e.target.value)}>
                  {products.map(x => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              ) : (
                <Input id={`${id}-${p.key}`} value={String(values[p.key] ?? '')} placeholder={p.placeholder} maxLength={80} onChange={e => set(p.key, e.target.value)} />
              )}
            </div>
          ))}
        </div>
      )}
      <p className="text-sm font-medium" aria-live="polite">
        {countText(count, card.objectType)}
      </p>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={e => {
          e.preventDefault()
          setError(null)
          startTransition(async () => {
            const r = await saveTemplate(card.key, values, name)
            if (!r.ok) return setError(r.error)
            router.push(`/segmenti/${r.data.id}`)
          })
        }}
      >
        <div className="min-w-56 flex-1 space-y-1.5">
          <Label htmlFor={`${id}-name`}>Nome del segmento</Label>
          <Input
            id={`${id}-name`}
            value={name}
            maxLength={120}
            onChange={e => {
              setNamed(true)
              setName(e.target.value)
            }}
          />
        </div>
        <Button type="submit" disabled={pending || typeof count !== 'number'}>
          Salva come segmento
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </li>
  )
}

/** The starting points that find someone today, each with its numbers and a live count. */
export function TemplateCards({ cards, products }: { cards: TemplateCard[]; products: { id: string; name: string }[] }) {
  return (
    <ul className="grid gap-3 md:grid-cols-2" aria-label="Gruppi pronti">
      {cards.map(c => (
        <Card key={c.key} card={c} products={products} />
      ))}
    </ul>
  )
}
