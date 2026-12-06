'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createContext, useCallback, useContext, useEffect, useRef, useState, useTransition } from 'react'
import { ArrowLeft, ArrowRight, Check, CircleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { STEP_LABEL, stepNumber, type StepKey } from '@/features/campaigns/steps'
import { cn } from '@/lib/utils'

// Nuova campagna in 5 passi (plan tappa 11, Task 2): the bar of the steps, always on top, and Indietro / Avanti.
// The step on screen registers how it saves itself: every move to another step saves it first (choice 2A).

type Save = () => Promise<{ ok: true } | { ok: false; error: string }>
const SaveContext = createContext<(fn: Save | null) => void>(() => {})

/** Used by a step: what to run before leaving it. */
export function useStepSave(fn: Save) {
  const register = useContext(SaveContext)
  const ref = useRef(fn)
  useEffect(() => {
    ref.current = fn
  })
  // Registered once; the latest closure runs.
  useEffect(() => {
    register(() => ref.current())
    return () => register(null)
  }, [register])
}

export function StepShell({
  campaignId,
  steps,
  current,
  missing,
  canEdit,
  children,
}: {
  campaignId: string
  steps: StepKey[]
  current: StepKey
  /** What each step still misses (empty = done). */
  missing: Record<StepKey, string[]>
  canEdit: boolean
  children: React.ReactNode
}) {
  const router = useRouter()
  const save = useRef<Save | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const register = useCallback((fn: Save | null) => {
    save.current = fn
  }, [])
  const at = steps.indexOf(current)
  const href = (s: StepKey) => `/campagne/${campaignId}/modifica?passo=${stepNumber(s)}`

  const go = (s: StepKey) =>
    startTransition(async () => {
      setError(null)
      if (canEdit && save.current) {
        const r = await save.current()
        if (!r.ok) return setError(r.error)
      }
      router.push(href(s))
    })

  return (
    <SaveContext.Provider value={register}>
      <nav aria-label="Passi della campagna" className="rounded-xl border bg-card p-2">
        <p className="px-2 py-1 text-sm font-medium sm:hidden">
          Passo {at + 1} di {steps.length}: {STEP_LABEL[current]}
        </p>
        <ol className="hidden gap-1 sm:flex">
          {steps.map((s, i) => {
            const done = missing[s].length === 0 && s !== 'check'
            const here = s === current
            return (
              <li key={s} className="min-w-0 flex-1">
                <Link
                  href={href(s)}
                  aria-current={here ? 'step' : undefined}
                  onClick={e => {
                    e.preventDefault()
                    if (!here) go(s)
                  }}
                  className={cn(
                    'flex items-center gap-2 rounded-lg px-3 py-2 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
                    here && 'bg-muted font-semibold',
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      'flex size-6 shrink-0 items-center justify-center rounded-full border text-xs tabular-nums',
                      here && 'border-primary bg-primary text-primary-foreground',
                    )}
                  >
                    {done && !here ? <Check className="size-3.5" /> : i + 1}
                  </span>
                  <span className="truncate">{STEP_LABEL[s]}</span>
                  {!done && s !== 'check' && !here && missing[s].length > 0 && i < at && <CircleAlert className="size-4 shrink-0 text-destructive" aria-label="Da completare" />}
                  {done && !here && <span className="sr-only">(completo)</span>}
                </Link>
              </li>
            )
          })}
        </ol>
      </nav>

      {children}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-between gap-2 border-t pt-4">
        {at > 0 ? (
          <Button variant="outline" disabled={pending} onClick={() => go(steps[at - 1])}>
            <ArrowLeft aria-hidden />
            Indietro
          </Button>
        ) : (
          <span />
        )}
        {at < steps.length - 1 && (
          <Button disabled={pending} onClick={() => go(steps[at + 1])}>
            Avanti: {STEP_LABEL[steps[at + 1]]}
            <ArrowRight aria-hidden />
          </Button>
        )}
      </div>
    </SaveContext.Provider>
  )
}
