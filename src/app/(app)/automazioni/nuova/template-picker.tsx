'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import type { AutomationKind } from '@/db/schema'
import { createAutomation } from '@/features/automations/actions'

type Template = { key: string; name: string; description: string; needsList: boolean }

const BLANK: { kind: AutomationKind; name: string; text: string }[] = [
  { kind: 'sequence', name: 'Sequenza', text: 'Più email una dopo l’altra a chi entra in una lista o in un segmento.' },
  { kind: 'trigger', name: 'Al verificarsi di qualcosa', text: 'Parte da un fatto: un compleanno, un premio, un ordine, un’assenza.' },
  { kind: 'newsletter', name: 'Newsletter a cadenza fissa', text: 'Un’uscita ogni settimana o ogni mese, che approvi prima che parta.' },
]

const card =
  'flex h-full w-full flex-col items-start gap-1 rounded-xl border bg-card p-4 text-left outline-none hover:border-ring focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60'
const selectClass = 'h-9 w-full rounded-lg border border-input bg-card px-2 text-sm'

export function TemplatePicker({ templates, lists }: { templates: Template[]; lists: { id: string; name: string }[] }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [choosingList, setChoosingList] = useState<Template | null>(null)
  const [listId, setListId] = useState(lists[0]?.id ?? '')
  const [pending, startTransition] = useTransition()
  const create = (from: Parameters<typeof createAutomation>[0]) =>
    startTransition(async () => {
      setError(null)
      const r = await createAutomation(from)
      if (!r.ok) return setError(r.error)
      router.push(`/automazioni/${r.data.id}`)
    })
  const grid = 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3'

  return (
    <div className="space-y-6">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <section aria-labelledby="a-ready" className="space-y-2">
        <h2 id="a-ready" className="text-sm font-medium text-muted-foreground">
          Modelli pronti
        </h2>
        <ul className={grid}>
          {templates.map(t => (
            <li key={t.key}>
              <button type="button" className={card} disabled={pending} onClick={() => (t.needsList ? setChoosingList(t) : create({ templateKey: t.key }))}>
                <span className="font-medium">{t.name}</span>
                <span className="text-sm text-muted-foreground">{t.description}</span>
              </button>
            </li>
          ))}
        </ul>
        {choosingList && (
          <div className="space-y-2 rounded-xl border bg-card p-4">
            <p className="font-medium">{choosingList.name}: da quale lista parte?</p>
            {lists.length === 0 ? (
              <p className="text-sm text-muted-foreground">Prima crea una mailing list: chi si iscrive riceverà il benvenuto.</p>
            ) : (
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-48 flex-1 space-y-1">
                  <Label htmlFor="start-list">Lista</Label>
                  <select id="start-list" className={selectClass} value={listId} onChange={e => setListId(e.target.value)}>
                    {lists.map(l => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
                <Button disabled={pending || !listId} onClick={() => create({ templateKey: choosingList.key, listId })}>
                  Crea
                </Button>
                <Button variant="ghost" onClick={() => setChoosingList(null)}>
                  Annulla
                </Button>
              </div>
            )}
          </div>
        )}
      </section>
      <section aria-labelledby="a-blank" className="space-y-2">
        <h2 id="a-blank" className="text-sm font-medium text-muted-foreground">
          Da zero
        </h2>
        <ul className={grid}>
          {BLANK.map(b => (
            <li key={b.kind}>
              <button type="button" className={card} disabled={pending} onClick={() => create({ blank: b.kind })}>
                <span className="font-medium">{b.name}</span>
                <span className="text-sm text-muted-foreground">{b.text}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
