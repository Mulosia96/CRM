'use client'

import { useCallback, useRef, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { uploadEmailImage } from '@/features/email/actions'
import type { Block, ColumnBlock } from '@/features/email/blocks'
import { BLOCK_LABEL } from './block-meta'
import { insertToken, MergeFieldMenu } from './merge-field-menu'
import { RichText } from './text-toolbar'

const selectClass = 'h-9 rounded-lg border border-input bg-card px-2 text-sm'

function Align({ value, onChange }: { value: 'left' | 'center' | 'right'; onChange: (v: 'left' | 'center' | 'right') => void }) {
  return (
    <div className="space-y-1">
      <Label htmlFor="block-align">Allineamento</Label>
      <select id="block-align" className={selectClass} value={value} onChange={e => onChange(e.target.value as 'left' | 'center' | 'right')}>
        <option value="left">A sinistra</option>
        <option value="center">Al centro</option>
        <option value="right">A destra</option>
      </select>
    </div>
  )
}

/** A published landing page a link can go to (tappa 13: "Collega una landing page"). */
export type LinkablePage = { name: string; url: string }

/** Where a link of a button or an image goes: the business site, one of the landing pages, or another https page. */
function LinkField({
  id,
  label,
  value,
  onChange,
  optional,
  pages = [],
}: {
  id: string
  label: string
  value: string | undefined
  onChange: (v: string | undefined) => void
  optional?: boolean
  pages?: LinkablePage[]
}) {
  const toSite = value === '{{sito}}'
  const page = pages.find(p => p.url === value)
  const toPage = !!page
  return (
    <fieldset className="space-y-1">
      <legend className="text-sm font-medium">{label}</legend>
      <label className="flex items-center gap-2 text-sm">
        <input type="radio" name={`${id}-target`} checked={toSite} onChange={() => onChange('{{sito}}')} />
        Il sito della tua attività
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="radio" name={`${id}-target`} checked={!toSite && !toPage && value !== undefined} onChange={() => onChange('https://')} />
        Un’altra pagina
      </label>
      {pages.length > 0 && (
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name={`${id}-target`} checked={toPage} onChange={() => onChange(pages[0].url)} />
          Una tua landing page
        </label>
      )}
      {toPage && (
        <select
          id={`${id}-page`}
          aria-label="Landing page"
          className={`${selectClass} w-full`}
          value={page?.url ?? ''}
          onChange={e => onChange(e.target.value)}
        >
          {pages.map(p => (
            <option key={p.url} value={p.url}>
              {p.name}
            </option>
          ))}
        </select>
      )}
      {optional && (
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name={`${id}-target`} checked={value === undefined} onChange={() => onChange(undefined)} />
          Nessun collegamento
        </label>
      )}
      {!toSite && !toPage && value !== undefined && (
        <Input id={id} aria-label={`Indirizzo: ${label}`} value={value} onChange={e => onChange(e.target.value)} placeholder="https://" />
      )}
    </fieldset>
  )
}

/** Options of the selected block, few and clear (design 2026-11-02 §5.1). */
export function BlockPanel({ block, onChange, readOnly, pages }: { block: Block; onChange: (b: Block) => void; readOnly: boolean; pages?: LinkablePage[] }) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const caret = useRef<number | null>(null)
  const insertIntoText = useRef<((token: string) => void) | null>(null)
  const registerInsert = useCallback((fn: (token: string) => void) => {
    insertIntoText.current = fn
  }, [])
  const set = <K extends keyof Block>(patch: Partial<Block> & { [P in K]?: Block[P] }) => onChange({ ...block, ...patch } as Block)
  const rememberCaret = (e: { currentTarget: HTMLInputElement }) => (caret.current = e.currentTarget.selectionStart)

  /** Blocks with a main text where "Inserisci campo" writes. */
  const takesFields = block.type === 'heading' || block.type === 'button' || block.type === 'text'
  // Event handler: the refs (cursor position, text editor) are read only when a field is picked.
  function pickField(token: string) {
    if (block.type === 'heading') set({ text: insertToken(block.text, token, caret.current) } as Partial<Block>)
    else if (block.type === 'button') set({ label: insertToken(block.label, token, caret.current) } as Partial<Block>)
    else if (block.type === 'text') insertIntoText.current?.(token)
  }

  const upload = (apply: (url: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const form = new FormData()
    form.set('file', file)
    setError(null)
    startTransition(async () => {
      const r = await uploadEmailImage(form)
      if (!r.ok) return setError(r.error)
      apply(r.data.url)
    })
  }

  return (
    <section aria-label={`Opzioni: ${BLOCK_LABEL[block.type]}`} className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{BLOCK_LABEL[block.type]}</h3>
        {takesFields && !readOnly && <MergeFieldMenu onPick={pickField} />}
      </div>
      <fieldset disabled={readOnly} className="min-w-0 space-y-3">
        {block.type === 'heading' && (
          <>
            <div className="space-y-1">
              <Label htmlFor="block-heading">Testo del titolo</Label>
              <Input
                id="block-heading"
                value={block.text}
                onChange={e => set({ text: e.target.value } as Partial<Block>)}
                onSelect={rememberCaret}
                onKeyUp={rememberCaret}
              />
            </div>
            <Align value={block.align} onChange={align => set({ align } as Partial<Block>)} />
          </>
        )}
        {block.type === 'text' && (
          <>
            <RichText id={block.id} html={block.html} label="Testo" onChange={html => set({ html } as Partial<Block>)} registerInsert={registerInsert} />
            <Align value={block.align} onChange={align => set({ align } as Partial<Block>)} />
          </>
        )}
        {block.type === 'button' && (
          <>
            <div className="space-y-1">
              <Label htmlFor="block-button">Testo del pulsante</Label>
              <Input
                id="block-button"
                value={block.label}
                onChange={e => set({ label: e.target.value } as Partial<Block>)}
                onSelect={rememberCaret}
                onKeyUp={rememberCaret}
              />
            </div>
            <LinkField
              id="button-link"
              label="Dove porta"
              value={block.href}
              pages={pages}
              onChange={href => set({ href: href ?? '{{sito}}' } as Partial<Block>)}
            />
            <Align value={block.align} onChange={align => set({ align } as Partial<Block>)} />
          </>
        )}
        {block.type === 'image' && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- preview of an uploaded image */}
              {block.url && <img src={block.url} alt="" className="h-16 max-w-40 rounded border object-cover" />}
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp"
                aria-label="Scegli l’immagine"
                className="sr-only"
                onChange={upload(url => set({ url } as Partial<Block>))}
              />
              <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => fileRef.current?.click()}>
                {block.url ? 'Cambia immagine' : 'Carica l’immagine'}
              </Button>
            </div>
            <div className="space-y-1">
              <Label htmlFor="block-alt">Descrizione (per chi non vede le immagini)</Label>
              <Input id="block-alt" value={block.alt} onChange={e => set({ alt: e.target.value } as Partial<Block>)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="block-width">Larghezza</Label>
              <select id="block-width" className={selectClass} value={block.width} onChange={e => set({ width: e.target.value } as Partial<Block>)}>
                <option value="full">Tutta la larghezza</option>
                <option value="half">Metà</option>
              </select>
            </div>
            <LinkField
              id="image-link"
              label="Cliccando l’immagine"
              value={block.href}
              pages={pages}
              onChange={href => set({ href } as Partial<Block>)}
              optional
            />
          </>
        )}
        {block.type === 'columns' && (
          <div className="grid gap-3 sm:grid-cols-2">
            {(['left', 'right'] as const).map(side => {
              const first = block[side][0] as ColumnBlock | undefined
              return (
                <div key={side} className="space-y-1">
                  <span className="text-sm font-medium">{side === 'left' ? 'Colonna di sinistra' : 'Colonna di destra'}</span>
                  {first?.type === 'text' ? (
                    <RichText
                      id={first.id}
                      html={first.html}
                      label={side === 'left' ? 'Testo di sinistra' : 'Testo di destra'}
                      onChange={html => set({ [side]: [{ ...first, html }, ...block[side].slice(1)] } as Partial<Block>)}
                    />
                  ) : (
                    <p className="text-sm text-muted-foreground">Questa colonna contiene un’immagine o un pulsante.</p>
                  )}
                </div>
              )
            })}
          </div>
        )}
        {block.type === 'spacer' && (
          <div className="space-y-1">
            <Label htmlFor="block-size">Altezza</Label>
            <select id="block-size" className={selectClass} value={block.size} onChange={e => set({ size: e.target.value } as Partial<Block>)}>
              <option value="s">Piccola</option>
              <option value="m">Media</option>
              <option value="l">Grande</option>
            </select>
          </div>
        )}
        {block.type === 'social' &&
          (['facebook', 'instagram', 'whatsapp', 'website'] as const).map(k => (
            <div key={k} className="space-y-1">
              <Label htmlFor={`social-${k}`}>{{ facebook: 'Facebook', instagram: 'Instagram', whatsapp: 'WhatsApp (link wa.me)', website: 'Sito' }[k]}</Label>
              <Input
                id={`social-${k}`}
                value={block[k] ?? ''}
                placeholder="https://"
                onChange={e => set({ [k]: e.target.value || undefined } as Partial<Block>)}
              />
            </div>
          ))}
        {block.type === 'divider' && <p className="text-sm text-muted-foreground">Una linea sottile per separare le parti dell’email.</p>}
        {(block.type === 'logo' || block.type === 'footer') && (
          <p className="text-sm text-muted-foreground">
            Si prende dallo stile delle email (Email e campagne → Stile delle email).
            {block.type === 'footer' && ' Resta sempre in fondo, con il link per non ricevere più email.'}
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
