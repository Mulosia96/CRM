'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { RichText } from '@/components/email-editor/text-toolbar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { uploadEmailImage } from '@/features/email/actions'
import type { PageBlock } from '@/features/landing/blocks'
import { PAGE_BLOCK_LABEL } from '@/features/landing/edit'
import { romeLocalToUtc, utcToRomeLocal } from '@/lib/rome-time'

const selectClass = 'h-9 w-full rounded-lg border border-input bg-card px-2 text-sm'
type Align = 'left' | 'center' | 'right'

function AlignField({ value, onChange }: { value: Align; onChange: (v: Align) => void }) {
  return (
    <div className="space-y-1">
      <Label htmlFor="pb-align">Allineamento</Label>
      <select id="pb-align" className={selectClass} value={value} onChange={e => onChange(e.target.value as Align)}>
        <option value="left">A sinistra</option>
        <option value="center">Al centro</option>
        <option value="right">A destra</option>
      </select>
    </div>
  )
}

/** Where a button goes: the form of the page, another page, a phone call or an email. */
function ButtonTarget({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const kind = value === '#modulo' ? 'form' : value.startsWith('tel:') ? 'tel' : value.startsWith('mailto:') ? 'mail' : 'page'
  return (
    <fieldset className="space-y-1">
      <legend className="text-sm font-medium">Dove porta</legend>
      {(
        [
          ['form', 'Al modulo della pagina', '#modulo'],
          ['page', 'A un’altra pagina', 'https://'],
          ['tel', 'A una telefonata', 'tel:'],
          ['mail', 'A un’email', 'mailto:'],
        ] as const
      ).map(([k, label, start]) => (
        <label key={k} className="flex items-center gap-2 text-sm">
          <input type="radio" name="pb-target" checked={kind === k} onChange={() => onChange(start)} />
          {label}
        </label>
      ))}
      {kind !== 'form' && (
        <Input
          aria-label="Indirizzo del pulsante"
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={kind === 'tel' ? 'tel:+39070123456' : kind === 'mail' ? 'mailto:info@esempio.it' : 'https://'}
        />
      )}
    </fieldset>
  )
}

/** Options of the chosen block of a landing page. */
export function PageBlockPanel({
  block,
  forms,
  onChange,
  readOnly,
}: {
  block: PageBlock
  forms: { id: string; name: string }[]
  onChange: (b: PageBlock) => void
  readOnly: boolean
}) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const set = (patch: Record<string, unknown>) => onChange({ ...block, ...patch } as PageBlock)

  const upload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const data = new FormData()
    data.set('file', file)
    setError(null)
    startTransition(async () => {
      const r = await uploadEmailImage(data)
      if (!r.ok) return setError(r.error)
      set({ url: r.data.url })
    })
  }

  return (
    <section aria-label={`Opzioni: ${PAGE_BLOCK_LABEL[block.type]}`} className="space-y-3 rounded-xl border bg-card p-4">
      <h3 className="font-semibold">{PAGE_BLOCK_LABEL[block.type]}</h3>
      <fieldset disabled={readOnly} className="min-w-0 space-y-3">
        {block.type === 'heading' && (
          <>
            <div className="space-y-1">
              <Label htmlFor="pb-heading">Testo del titolo</Label>
              <Input id="pb-heading" value={block.text} onChange={e => set({ text: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pb-level">Grandezza</Label>
              <select id="pb-level" className={selectClass} value={block.level} onChange={e => set({ level: e.target.value })}>
                <option value="1">Grande (il titolo della pagina)</option>
                <option value="2">Medio (il titolo di una sezione)</option>
                <option value="3">Piccolo</option>
              </select>
            </div>
            <AlignField value={block.align} onChange={align => set({ align })} />
          </>
        )}
        {block.type === 'text' && (
          <>
            <RichText id={block.id} html={block.html} label="Testo" onChange={html => set({ html })} />
            <AlignField value={block.align} onChange={align => set({ align })} />
          </>
        )}
        {block.type === 'image' && (
          <>
            <div className="space-y-1">
              <Label htmlFor="pb-image-file">Carica un’immagine</Label>
              <Input id="pb-image-file" type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={upload} disabled={pending} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pb-image-url">Oppure il suo indirizzo</Label>
              <Input id="pb-image-url" value={block.url} placeholder="https://" onChange={e => set({ url: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pb-image-alt">Descrizione per chi non vede l’immagine</Label>
              <Input id="pb-image-alt" value={block.alt} onChange={e => set({ alt: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pb-image-width">Larghezza</Label>
              <select id="pb-image-width" className={selectClass} value={block.width} onChange={e => set({ width: e.target.value })}>
                <option value="full">Tutta la colonna</option>
                <option value="half">Metà</option>
              </select>
            </div>
          </>
        )}
        {block.type === 'button' && (
          <>
            <div className="space-y-1">
              <Label htmlFor="pb-button">Scritta del pulsante</Label>
              <Input id="pb-button" value={block.label} onChange={e => set({ label: e.target.value })} />
            </div>
            <ButtonTarget value={block.href} onChange={href => set({ href })} />
            <AlignField value={block.align} onChange={align => set({ align })} />
          </>
        )}
        {block.type === 'video' && (
          <>
            <div className="space-y-1">
              <Label htmlFor="pb-video">Link del video di YouTube o Vimeo</Label>
              <Input id="pb-video" value={block.url} placeholder="https://www.youtube.com/watch?v=…" onChange={e => set({ url: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pb-video-title">Titolo del video</Label>
              <Input id="pb-video-title" value={block.title} onChange={e => set({ title: e.target.value })} />
            </div>
            <p className="text-xs text-muted-foreground">Il video si carica solo quando il visitatore lo apre: niente cookie di YouTube prima del clic.</p>
          </>
        )}
        {block.type === 'form' && (
          <>
            <div className="space-y-1">
              <Label htmlFor="pb-form">Modulo da mostrare</Label>
              <select id="pb-form" className={selectClass} value={block.formId} onChange={e => set({ formId: e.target.value })}>
                <option value="">Scegli…</option>
                {forms.map(f => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="pb-form-button">Scritta del pulsante</Label>
              <Input id="pb-form-button" value={block.button} onChange={e => set({ button: e.target.value })} />
            </div>
            <p className="text-xs text-muted-foreground">
              Campi, consensi e cosa succede dopo l’invio si scelgono in{' '}
              <Link href="/contatti/moduli" className="underline">
                Moduli
              </Link>
              .
            </p>
          </>
        )}
        {block.type === 'countdown' && (
          <>
            <div className="space-y-1">
              <Label htmlFor="pb-until">Fino a (ora italiana)</Label>
              <Input
                id="pb-until"
                type="datetime-local"
                value={utcToRomeLocal(new Date(block.until)).slice(0, 16)}
                onChange={e =>
                  e.target.value &&
                  set({
                    until: romeLocalToUtc(e.target.value)
                      .toISOString()
                      .replace(/\.\d{3}Z$/, 'Z'),
                  })
                }
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pb-count-label">Scritta sopra</Label>
              <Input id="pb-count-label" value={block.label} onChange={e => set({ label: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pb-count-end">Quando è finito</Label>
              <Input id="pb-count-end" value={block.ended} onChange={e => set({ ended: e.target.value })} />
            </div>
          </>
        )}
        {block.type === 'reviews' && (
          <ol className="space-y-3">
            {block.items.map((r, i) => {
              const setItem = (patch: Partial<typeof r>) => set({ items: block.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) })
              return (
                <li key={i} className="space-y-2 rounded-lg border p-3">
                  <div className="space-y-1">
                    <Label htmlFor={`pb-rev-name-${i}`}>Chi la scrive</Label>
                    <Input id={`pb-rev-name-${i}`} value={r.name} onChange={e => setItem({ name: e.target.value })} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`pb-rev-text-${i}`}>Recensione</Label>
                    <Textarea id={`pb-rev-text-${i}`} value={r.text} onChange={e => setItem({ text: e.target.value })} />
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="space-y-1">
                      <Label htmlFor={`pb-rev-stars-${i}`}>Stelle</Label>
                      <select id={`pb-rev-stars-${i}`} className={selectClass} value={r.stars} onChange={e => setItem({ stars: Number(e.target.value) })}>
                        {[5, 4, 3, 2, 1].map(n => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Togli la recensione di ${r.name}`}
                      onClick={() => set({ items: block.items.filter((_, j) => j !== i) })}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                </li>
              )
            })}
            {block.items.length < 12 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => set({ items: [...block.items, { name: 'Nome', text: 'Recensione', stars: 5 }] })}
              >
                <Plus aria-hidden />
                Aggiungi recensione
              </Button>
            )}
            <p className="text-xs text-muted-foreground">Scrivi solo recensioni vere dei tuoi clienti.</p>
          </ol>
        )}
        {block.type === 'spacer' && (
          <div className="space-y-1">
            <Label htmlFor="pb-space">Altezza</Label>
            <select id="pb-space" className={selectClass} value={block.size} onChange={e => set({ size: e.target.value })}>
              <option value="s">Piccola</option>
              <option value="m">Media</option>
              <option value="l">Grande</option>
            </select>
          </div>
        )}
        {block.type === 'footer' && (
          <div className="space-y-1">
            <Label htmlFor="pb-footer">Testo (vuoto = quello delle email)</Label>
            <Textarea id="pb-footer" value={block.text} onChange={e => set({ text: e.target.value })} />
          </div>
        )}
        {(block.type === 'logo' || block.type === 'divider') && (
          <p className="text-sm text-muted-foreground">
            {block.type === 'logo' ? 'Il logo è quello dello stile delle email (Campagne › Stile).' : 'Una linea sottile per separare.'}
          </p>
        )}
      </fieldset>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  )
}
