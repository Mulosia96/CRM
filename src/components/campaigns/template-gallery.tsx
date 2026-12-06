'use client'

import { FilePlus2 } from 'lucide-react'
import type { ContentSource } from '@/features/campaigns/service'

export type GalleryTemplates = {
  saved: { id: string; name: string; subject: string }[]
  /** `first`: the occasion of the kind of campaign, shown before the others. */
  ready: { key: string; name: string; subject: string; mine: boolean; first: boolean }[]
}

function Choice({ title, subtitle, disabled, onPick }: { title: string; subtitle: string; disabled: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onPick}
      className="flex h-full w-full flex-col items-start gap-1 rounded-xl border bg-card p-4 text-left outline-none hover:border-ring focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
    >
      <span className="font-medium">{title}</span>
      <span className="text-sm text-muted-foreground">{subtitle}</span>
    </button>
  )
}

/** Where the email starts: a template of the business, a ready-made one (its occasion and family first), or the blank page. */
export function TemplateGallery({ saved, ready, disabled, onPick }: GalleryTemplates & { disabled: boolean; onPick: (from: ContentSource) => void }) {
  const order = (a: GalleryTemplates['ready'][number], b: GalleryTemplates['ready'][number]) => Number(b.first) - Number(a.first)
  const grid = 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3'
  return (
    <div className="space-y-6">
      {saved.length > 0 && (
        <section aria-labelledby="t-saved" className="space-y-2">
          <h2 id="t-saved" className="text-sm font-medium text-muted-foreground">
            I tuoi modelli
          </h2>
          <ul className={grid}>
            {saved.map(t => (
              <li key={t.id}>
                <Choice title={t.name} subtitle={t.subject} disabled={disabled} onPick={() => onPick({ templateId: t.id })} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {(
        [
          ['t-mine', 'Per la tua attività', ready.filter(t => t.mine).sort(order)],
          ['t-other', 'Altri modelli', ready.filter(t => !t.mine).sort(order)],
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
                  disabled={disabled}
                  onClick={() => onPick({ blank: true })}
                  className="flex h-full w-full items-center gap-3 rounded-xl border border-dashed bg-card p-4 text-left outline-none hover:border-ring focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <FilePlus2 className="size-5 text-primary" aria-hidden />
                  <span className="font-medium">Pagina bianca</span>
                </button>
              </li>
            )}
            {items.map(t => (
              <li key={t.key}>
                <Choice title={t.name} subtitle={t.subject} disabled={disabled} onPick={() => onPick({ templateKey: t.key })} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
