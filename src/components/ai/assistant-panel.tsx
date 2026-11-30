'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Sparkles, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import type { AssistantJob } from '@/features/ai/jobs'
import { AskReport } from './ask-report'

type Props = {
  jobs: AssistantJob[]
  canAskReport: boolean
  /** The plan has no assistant: only the owner sees where to get it. */
  upsell: boolean
  owner: boolean
  credits: { left: number | null; limit: number | null }
}

/** "Assistente" in the top bar (plan tappa 9, Task 4): a side panel with the jobs of this page first. */
export function AssistantPanel({ jobs, canAskReport, upsell, owner, credits }: Props) {
  const [open, setOpen] = useState(false)
  const pathname = usePathname()
  const here = jobs.filter(j => j.paths.some(p => pathname.startsWith(p)))
  const others = jobs.filter(j => !here.includes(j))
  const list = (items: AssistantJob[]) => (
    <ul className="space-y-2">
      {items.map(j => (
        <li key={j.key}>
          <Link href={j.href} onClick={() => setOpen(false)} className="block rounded-lg border p-3 outline-none hover:border-ring focus-visible:ring-2 focus-visible:ring-ring">
            <span className="block font-medium">{j.title}</span>
            <span className="block text-muted-foreground">{j.text}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <Sparkles className="size-5" aria-hidden />
        <span className="hidden sm:inline">Assistente</span>
        <span className="sr-only sm:hidden">Assistente</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          className="top-0 right-0 left-auto h-dvh max-w-full translate-x-0 translate-y-0 content-start overflow-y-auto rounded-none sm:max-w-md"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1">
              <DialogTitle className="flex items-center gap-2">
                <Sparkles className="size-4 text-primary" aria-hidden />
                Assistente
              </DialogTitle>
              <DialogDescription>Propone, tu controlli l’anteprima e decidi. Non manda email e non cancella niente da solo.</DialogDescription>
            </div>
            <Button variant="ghost" size="icon-sm" onClick={() => setOpen(false)}>
              <X aria-hidden />
              <span className="sr-only">Chiudi</span>
            </Button>
          </div>
          {upsell ? (
            <p>
              L’assistente IA è nel piano Pro.{' '}
              {owner && (
                <Link href="/impostazioni/abbonamento" onClick={() => setOpen(false)} className="text-primary underline underline-offset-4">
                  Apri l’abbonamento
                </Link>
              )}
            </p>
          ) : (
            <>
              {canAskReport && <AskReport compact onDone={() => setOpen(false)} />}
              {here.length > 0 && (
                <section aria-labelledby="ai-here" className="space-y-2">
                  <h2 id="ai-here" className="text-xs font-medium text-muted-foreground">
                    In questa pagina
                  </h2>
                  {list(here)}
                </section>
              )}
              {others.length > 0 && (
                <section aria-labelledby="ai-others" className="space-y-2">
                  <h2 id="ai-others" className="text-xs font-medium text-muted-foreground">
                    {here.length > 0 ? 'Altro' : 'Cosa posso fare'}
                  </h2>
                  {list(others)}
                </section>
              )}
              {credits.limit !== null && (
                <p className="text-xs text-muted-foreground">
                  Crediti IA rimasti questo mese: {credits.left} su {credits.limit}.
                </p>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
