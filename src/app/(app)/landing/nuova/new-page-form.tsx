'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createPage, deleteTemplate } from '@/features/landing/actions'
import type { ReadyTemplateKey } from '@/features/landing/templates'
import { cn } from '@/lib/utils'

type Choice = { kind: 'blank' } | { kind: 'ready'; key: ReadyTemplateKey } | { kind: 'own'; id: string }

/** A blank page, one of the five ready templates or one of the business's own (tappa 13, Task 4). */
export function NewPageForm({ ready, own }: { ready: { key: ReadyTemplateKey; name: string; description: string }[]; own: { id: string; name: string }[] }) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [choice, setChoice] = useState<Choice>({ kind: 'ready', key: 'contatti' })
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const options: { value: string; choice: Choice; title: string; text: string }[] = [
    ...ready.map(t => ({ value: `ready:${t.key}`, choice: { kind: 'ready', key: t.key } as Choice, title: t.name, text: t.description })),
    ...own.map(t => ({ value: `own:${t.id}`, choice: { kind: 'own', id: t.id } as Choice, title: t.name, text: 'Un tuo modello' })),
    { value: 'blank', choice: { kind: 'blank' }, title: 'Pagina bianca', text: 'Un titolo e un testo: il resto lo aggiungi tu.' },
  ]
  const current = choice.kind === 'blank' ? 'blank' : choice.kind === 'ready' ? `ready:${choice.key}` : `own:${choice.id}`

  return (
    <form
      className="space-y-4"
      onSubmit={e => {
        e.preventDefault()
        setError(null)
        startTransition(async () => {
          const r = await createPage({ name, ...(choice.kind === 'ready' ? { template: choice.key } : choice.kind === 'own' ? { templateId: choice.id } : {}) })
          if (!r.ok) return setError(r.error)
          router.push(`/landing/${r.data.id}`)
        })
      }}
    >
      <div className="max-w-md space-y-1">
        <Label htmlFor="page-name">Nome della pagina</Label>
        <Input id="page-name" placeholder="Promo di Natale" value={name} onChange={e => setName(e.target.value)} required maxLength={80} />
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Parti da</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {options.map(o => (
            <label
              key={o.value}
              className={cn(
                'flex cursor-pointer gap-3 rounded-xl border bg-card p-4 has-focus-visible:ring-2 has-focus-visible:ring-ring',
                current === o.value && 'border-primary ring-1 ring-primary',
              )}
            >
              <input type="radio" name="template" className="mt-1" checked={current === o.value} onChange={() => setChoice(o.choice)} />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{o.title}</span>
                <span className="block text-sm text-muted-foreground">{o.text}</span>
              </span>
              {o.choice.kind === 'own' && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Elimina il modello ${o.title}`}
                  onClick={() => {
                    const id = (o.choice as { id: string }).id
                    startTransition(async () => {
                      const r = await deleteTemplate(id)
                      if (!r.ok) setError(r.error)
                      else router.refresh()
                    })
                  }}
                >
                  <Trash2 aria-hidden />
                </Button>
              )}
            </label>
          ))}
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        Crea la pagina
      </Button>
    </form>
  )
}
