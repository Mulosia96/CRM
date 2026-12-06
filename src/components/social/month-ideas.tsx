'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { Lightbulb } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { monthIdeas } from '@/features/ai/actions'
import { formatDate } from '@/lib/format'

type Idea = { title: string; text: string; day: string }

/** "Idee per il mese" (tappa 16, Task 4): 4–8 ideas from the occasions and events of the month, one click to a draft. */
export function MonthIdeas({ month, label }: { month: string; label: string }) {
  const [open, setOpen] = useState(false)
  const [ideas, setIdeas] = useState<Idea[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const ask = () =>
    start(async () => {
      setError(null)
      const r = await monthIdeas(month)
      if (!r.ok) return setError(r.error)
      setIdeas(r.data)
    })
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          setOpen(true)
          if (!ideas) ask()
        }}
      >
        <Lightbulb aria-hidden />
        Idee per il mese
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Idee per {label}</DialogTitle>
            <DialogDescription>
              Dalle occasioni e dagli eventi del mese. Scegli un’idea: si apre un post in bozza da completare. Usa 1 credito IA.
            </DialogDescription>
          </DialogHeader>
          {pending && (
            <p role="status" className="text-sm">
              Sto pensando alle idee…
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {ideas && (
            <ol className="space-y-3" aria-label="Idee">
              {ideas.map((i, n) => (
                <li key={n} className="space-y-1 rounded-lg border p-3">
                  <p className="font-medium">{i.title}</p>
                  <p className="text-xs text-muted-foreground">Da pubblicare il {formatDate(i.day)}</p>
                  <p className="text-sm whitespace-pre-wrap">{i.text}</p>
                  <Button
                    size="sm"
                    nativeButton={false}
                    render={<Link href={`/social/nuovo?${new URLSearchParams({ titolo: i.title, testo: i.text, giorno: i.day }).toString()}`} />}
                  >
                    Crea la bozza
                    <span className="sr-only">: {i.title}</span>
                  </Button>
                </li>
              ))}
            </ol>
          )}
          {ideas && (
            <Button variant="outline" size="sm" onClick={ask} disabled={pending}>
              Altre idee
            </Button>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
