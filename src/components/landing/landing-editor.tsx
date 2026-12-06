'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import { Monitor, Smartphone } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { publishPage, saveAsTemplate, saveDraft, switchOffPage } from '@/features/landing/actions'
import { slugify, type LandingContent, type PageBlock } from '@/features/landing/blocks'
import { findBlock, updateBlock } from '@/features/landing/edit'
import { cn } from '@/lib/utils'
import type { FormView } from './islands'
import { PageBlockPanel } from './page-block-panel'
import { PageView, type PageBrand } from './page-view'
import { SectionList } from './section-list'

const STATUS = { draft: 'Bozza', published: 'Pubblicata', off: 'Spenta' } as const

export type EditorPage = {
  id: string
  name: string
  slug: string
  status: 'draft' | 'published' | 'off'
  draft: LandingContent
  /** The draft differs from what visitors see. */
  changed: boolean
}

type Props = {
  page: EditorPage
  brand: PageBrand
  forms: (FormView & { name: string })[]
  /** …/p/<attività>/ when the business already has its name in the links. */
  linkBase: string
  canEdit: boolean
  canPublish: boolean
}

/** The editor of a landing page (tappa 13, Task 3): sections on the left, options, preview on phone or computer. */
export function LandingEditor({ page, brand, forms, linkBase, canEdit, canPublish }: Props) {
  const router = useRouter()
  const [content, setContent] = useState(page.draft)
  const [name, setName] = useState(page.name)
  const [slug, setSlug] = useState(page.slug)
  const [selected, setSelected] = useState<string | null>(null)
  const [device, setDevice] = useState<'desktop' | 'phone'>('desktop')
  const [dirty, setDirty] = useState(false)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [pending, startTransition] = useTransition()
  const readOnly = !canEdit

  const change = (v: LandingContent) => {
    setContent(v)
    setDirty(true)
  }
  const current = selected
    ? (() => {
        const p = findBlock(content, selected)
        return p ? content.sections[p.section].columns[p.column][p.index] : null
      })()
    : null

  const latest = useRef({ name, slug, content })
  useEffect(() => {
    latest.current = { name, slug, content }
  }, [name, slug, content])

  const save = useCallback(
    async (quiet = false) => {
      const r = await saveDraft(page.id, { name: latest.current.name, slug: latest.current.slug, draft: latest.current.content })
      if (!r.ok) {
        setMessage({ kind: 'error', text: r.error })
        return false
      }
      setDirty(false)
      setSlug(r.data.slug)
      setSavedAt(new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }).format(new Date()))
      if (!quiet) setMessage({ kind: 'ok', text: 'Bozza salvata' })
      return true
    },
    [page.id],
  )

  // The draft is saved by itself every 30 seconds, as in the campaigns.
  useEffect(() => {
    if (!dirty || readOnly) return
    const id = setTimeout(() => void save(true), 30_000)
    return () => clearTimeout(id)
  }, [dirty, readOnly, save, content, name, slug])

  const run = (fn: () => Promise<void>) => {
    setMessage(null)
    startTransition(fn)
  }
  const url = `${linkBase}${slug}`

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
        <Badge variant={page.status === 'published' ? 'default' : 'secondary'}>{STATUS[page.status]}</Badge>
        {page.status === 'published' && (page.changed || dirty) && (
          <span className="text-sm text-muted-foreground">Ci sono modifiche non ancora pubblicate</span>
        )}
        <span className="mr-auto text-sm text-muted-foreground" aria-live="polite">
          {dirty ? 'Modifiche da salvare' : savedAt ? `Salvata alle ${savedAt}` : ''}
        </span>
        {canEdit && (
          <Button type="button" variant="outline" disabled={pending} onClick={() => run(async () => void (await save()))}>
            Salva bozza
          </Button>
        )}
        {canPublish && (
          <Button
            type="button"
            disabled={pending}
            onClick={() =>
              run(async () => {
                if (canEdit && !(await save(true))) return
                const r = await publishPage(page.id)
                if (!r.ok) return setMessage({ kind: 'error', text: r.error })
                setMessage({ kind: 'ok', text: 'Pagina pubblicata' })
                router.refresh()
              })
            }
          >
            {page.status === 'published' ? 'Pubblica le modifiche' : 'Pubblica'}
          </Button>
        )}
        {canPublish && page.status === 'published' && (
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() =>
              run(async () => {
                const r = await switchOffPage(page.id)
                if (!r.ok) return setMessage({ kind: 'error', text: r.error })
                setMessage({ kind: 'ok', text: 'Pagina spenta: chi apre il link legge che non è più disponibile' })
                router.refresh()
              })
            }
          >
            Spegni
          </Button>
        )}
      </div>
      {message && (
        <p role={message.kind === 'error' ? 'alert' : 'status'} className={cn('text-sm font-medium', message.kind === 'error' && 'text-destructive')}>
          {message.text}
        </p>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div className="space-y-4">
          <details className="rounded-xl border bg-card p-4">
            <summary className="cursor-pointer font-semibold">Impostazioni della pagina</summary>
            <fieldset disabled={readOnly} className="mt-3 min-w-0 space-y-3">
              <div className="space-y-1">
                <Label htmlFor="lp-name">Nome della pagina</Label>
                <Input
                  id="lp-name"
                  value={name}
                  onChange={e => {
                    setName(e.target.value)
                    setDirty(true)
                  }}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="lp-slug">Nome nel link</Label>
                <Input
                  id="lp-slug"
                  value={slug}
                  disabled={page.status === 'published'}
                  aria-describedby="lp-slug-help"
                  onChange={e => {
                    setSlug(slugify(e.target.value))
                    setDirty(true)
                  }}
                />
                <p id="lp-slug-help" className="text-xs break-all text-muted-foreground">
                  {url}
                  {page.status === 'published' && ' (si cambia solo con la pagina spenta)'}
                </p>
              </div>
              <div className="space-y-1">
                <Label htmlFor="lp-title">Titolo per Google e i social</Label>
                <Input
                  id="lp-title"
                  maxLength={70}
                  value={content.meta.title}
                  onChange={e => change({ ...content, meta: { ...content.meta, title: e.target.value } })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="lp-desc">Descrizione per Google e i social</Label>
                <Textarea
                  id="lp-desc"
                  maxLength={160}
                  value={content.meta.description}
                  onChange={e => change({ ...content, meta: { ...content.meta, description: e.target.value } })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="lp-share">Immagine di condivisione (indirizzo)</Label>
                <Input
                  id="lp-share"
                  placeholder="https://"
                  value={content.meta.shareImage ?? ''}
                  onChange={e => change({ ...content, meta: { ...content.meta, shareImage: e.target.value || undefined } })}
                />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={content.meta.noindex} onCheckedChange={v => change({ ...content, meta: { ...content.meta, noindex: v } })} />
                Non mostrare su Google
              </label>
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <Label htmlFor="lp-color">Colore principale di questa pagina</Label>
                  <input
                    id="lp-color"
                    type="color"
                    className="h-9 w-16 rounded border border-input bg-card"
                    value={content.primaryColor ?? brand.primaryColor}
                    onChange={e => change({ ...content, primaryColor: e.target.value })}
                  />
                </div>
                {content.primaryColor && (
                  <Button type="button" variant="outline" size="sm" onClick={() => change({ ...content, primaryColor: null })}>
                    Usa il colore dell’attività
                  </Button>
                )}
              </div>
            </fieldset>
            {canEdit && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3"
                disabled={pending}
                onClick={() =>
                  run(async () => {
                    if (!(await save(true))) return
                    const r = await saveAsTemplate(page.id, name)
                    setMessage(r.ok ? { kind: 'ok', text: `Salvata come modello “${name}”` } : { kind: 'error', text: r.error })
                  })
                }
              >
                Salva come modello
              </Button>
            )}
          </details>
          <SectionList value={content} selected={selected} readOnly={readOnly} onSelect={setSelected} onChange={change} />
          {current && (
            <PageBlockPanel
              key={current.id}
              block={current}
              forms={forms.map(f => ({ id: f.id, name: f.name }))}
              readOnly={readOnly}
              onChange={(b: PageBlock) => change(updateBlock(content, b))}
            />
          )}
        </div>
        <section aria-label="Anteprima" className="space-y-2 xl:sticky xl:top-4 xl:self-start">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Anteprima</h2>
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
                    'flex items-center gap-1 rounded-md px-2 py-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    device === key ? 'bg-primary text-primary-foreground' : 'hover:bg-accent',
                  )}
                >
                  <Icon className="size-4" aria-hidden />
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="max-h-[80vh] overflow-auto rounded-xl border bg-muted p-2">
            <div
              className={cn('mx-auto overflow-hidden rounded-lg border bg-background', device === 'phone' ? 'w-[375px] max-w-full' : 'w-full')}
              data-testid="landing-preview"
            >
              <PageView content={content} brand={brand} forms={Object.fromEntries(forms.map(f => [f.id, f]))} preview />
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
