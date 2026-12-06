'use client'

import { useId, useState, useTransition } from 'react'
import { Workflow } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { enrollByHand } from '@/features/automations/actions'
import type { ManualTarget } from '@/features/automations/manual'
import { selectClass } from './types'

const people = (n: number) => (n === 1 ? '1 persona' : `${n.toLocaleString('it-IT')} persone`)

/**
 * "Metti in automazione" (plan tappa 11, Task 4): the automations switched on that start by hand, and the button.
 * Up to 1,000 people enter at once; more enter in blocks, with a notice when it is done.
 */
export function EnrollByHand({
  automations,
  target,
  label = 'Metti in automazione',
  onDone,
}: {
  automations: { id: string; name: string }[]
  target: ManualTarget
  label?: string
  onDone?: () => void
}) {
  const id = useId()
  const [automationId, setAutomationId] = useState(automations.length === 1 ? automations[0].id : '')
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, startTransition] = useTransition()
  if (automations.length === 0) return null
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-48 flex-1 space-y-1">
          <label htmlFor={id} className="text-sm font-medium">
            Automazione
          </label>
          <select id={id} className={selectClass} value={automationId} onChange={e => setAutomationId(e.target.value)}>
            <option value="">Scegli l’automazione…</option>
            {automations.map(a => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
        <Button
          size="sm"
          disabled={!automationId || pending}
          onClick={() =>
            startTransition(async () => {
              setMessage(null)
              const r = await enrollByHand(automationId, target)
              if (!r.ok) return setMessage({ ok: false, text: r.error })
              const d = r.data
              setMessage({
                ok: true,
                text:
                  d.mode === 'background'
                    ? `Sono ${people(d.people)}: entrano a blocchi nei prossimi minuti. Quando ha finito te lo diciamo nelle notifiche.`
                    : d.skipped === 0
                      ? `${d.entered === 1 ? 'È entrata 1 persona' : `Sono entrate ${people(d.entered)}`}.`
                      : `${d.entered === 1 ? 'È entrata 1 persona' : `Sono entrate ${people(d.entered)}`}; ${people(d.skipped)} no: già dentro, oppure senza email, consenso o rientro.`,
              })
              onDone?.()
            })
          }
        >
          <Workflow aria-hidden />
          {label}
        </Button>
      </div>
      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'text-sm' : 'text-sm text-destructive'}>
          {message.text}
        </p>
      )}
    </div>
  )
}
