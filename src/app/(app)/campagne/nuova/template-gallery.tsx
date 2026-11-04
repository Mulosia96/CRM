'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { FilePlus2 } from 'lucide-react'
import { createCampaign } from '@/features/campaigns/actions'

type Start = { templateKey: string } | { templateId: string } | { blank: true }

function Choice({ title, subtitle, disabled, onPick }: { title: string; subtitle: string; disabled: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onPick}
      className="flex h-full flex-col items-start gap-1 rounded-xl border bg-card p-4 text-left outline-none hover:border-ring focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
    >
      <span className="font-medium">{title}</span>
      <span className="text-sm text-muted-foreground">{subtitle}</span>
    </button>
  )
}

export function TemplateGallery({
  saved,
  ready,
  eventId,
}: {
  saved: { id: string; name: string; subject: string }[]
  ready: { key: string; name: string; subject: string; mine: boolean }[]
  eventId?: string
}) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const pick = (from: Start) =>
    startTransition(async () => {
      setError(null)
      const r = await createCampaign(from, eventId)
      if (!r.ok) return setError(r.error)
      router.push(`/campagne/${r.data.id}/modifica`)
    })

  const grid = 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3'
  return (
    <div className="space-y-6">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {saved.length > 0 && (
        <section aria-labelledby="t-saved" className="space-y-2">
          <h2 id="t-saved" className="text-sm font-medium text-muted-foreground">
            I tuoi modelli
          </h2>
          <ul className={grid}>
            {saved.map(t => (
              <li key={t.id}>
                <Choice title={t.name} subtitle={t.subject} disabled={pending} onPick={() => pick({ templateId: t.id })} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {(
        [
          ['t-mine', 'Per la tua attività', ready.filter(t => t.mine)],
          ['t-other', 'Altri modelli', ready.filter(t => !t.mine)],
        ] as const
      ).map(([id, title, items]) => (
        <section key={id} aria-labelledby={id} className="space-y-2">
          <h2 id={id} className="text-sm font-medium text-muted-foreground">
            {title}
          </h2>
          <ul className={grid}>
            {id === 't-mine' && (
              <li>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => pick({ blank: true })}
                  className="flex h-full w-full items-center gap-3 rounded-xl border border-dashed bg-card p-4 text-left outline-none hover:border-ring focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <FilePlus2 className="size-5 text-primary" aria-hidden />
                  <span className="font-medium">Email vuota</span>
                </button>
              </li>
            )}
            {items.map(t => (
              <li key={t.key}>
                <Choice title={t.name} subtitle={t.subject} disabled={pending} onPick={() => pick({ templateKey: t.key })} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
