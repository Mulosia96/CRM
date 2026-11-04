'use client'

import { useEffect, useState } from 'react'
import { Monitor, Smartphone } from 'lucide-react'
import { previewEmail } from '@/features/email/actions'
import type { EmailContent } from '@/features/email/blocks'
import { cn } from '@/lib/utils'
import { previewable } from './block-meta'

/** The email as the example person receives it, on a computer (600 px) or on a phone (375 px). */
export function EmailPreview({ content }: { content: EmailContent }) {
  const [device, setDevice] = useState<'desktop' | 'phone'>('desktop')
  const [html, setHtml] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const id = setTimeout(async () => {
      const r = await previewEmail({ ...content, blocks: previewable(content.blocks) })
      if (r.ok) {
        setHtml(r.data.html)
        setError(null)
      } else setError(r.error)
    }, 350)
    return () => clearTimeout(id)
  }, [content])

  const width = device === 'phone' ? 375 : 600
  return (
    <section aria-label="Anteprima" className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Anteprima</h3>
        <div role="group" aria-label="Schermo" className="flex gap-1 rounded-lg border bg-card p-0.5">
          {(
            [
              ['desktop', 'Computer', Monitor],
              ['phone', 'Telefono', Smartphone],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              aria-pressed={device === key}
              onClick={() => setDevice(key)}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring',
                device === key && 'bg-accent font-medium text-foreground',
              )}
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </button>
          ))}
        </div>
      </div>
      {error && <p className="text-sm text-muted-foreground">Anteprima non aggiornata: {error}</p>}
      {/* On a narrow screen the 600px email scrolls sideways: the box takes the focus, so the keyboard can scroll it too. */}
      <div
        tabIndex={0}
        role="region"
        aria-label="Anteprima, scorri per vederla tutta"
        className="overflow-x-auto rounded-xl border bg-[#f4f4f7] p-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <iframe title="Anteprima dell’email" srcDoc={html} sandbox="" width={width} className="mx-auto block h-[640px] max-w-none rounded-lg bg-white" />
      </div>
    </section>
  )
}
