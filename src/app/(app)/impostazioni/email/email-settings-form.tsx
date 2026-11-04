'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { previewEmail, saveEmailStyle, uploadEmailImage } from '@/features/email/actions'
import type { EmailContent } from '@/features/email/blocks'
import type { EmailStyle } from '@/features/email/settings'

/** The email shown next to the form while the style changes. */
const SAMPLE: EmailContent = {
  subject: 'Anteprima',
  blocks: [
    { id: 'logo', type: 'logo' },
    { id: 'h', type: 'heading', text: 'Ciao {{nome}}, ecco le novità', align: 'left' },
    { id: 't', type: 'text', html: '<p>Così appariranno le tue email: logo in alto, il tuo colore sui pulsanti, i tuoi dati in fondo.</p>', align: 'left' },
    { id: 'b', type: 'button', label: 'Scopri di più', href: '{{sito}}', align: 'left' },
    { id: 'f', type: 'footer' },
  ],
}

export function EmailSettingsForm({ initial, canEdit }: { initial: EmailStyle; canEdit: boolean }) {
  const [style, setStyle] = useState(initial)
  const [html, setHtml] = useState('')
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, startTransition] = useTransition()
  const fileRef = useRef<HTMLInputElement>(null)
  const set = (k: keyof EmailStyle) => (e: { target: { value: string } }) => setStyle(s => ({ ...s, [k]: e.target.value }))

  // Live preview, a moment after the last change.
  useEffect(() => {
    const id = setTimeout(async () => {
      const r = await previewEmail(SAMPLE, style)
      if (r.ok) setHtml(r.data.html)
    }, 350)
    return () => clearTimeout(id)
  }, [style])

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <form
        className="space-y-4 self-start rounded-xl border bg-card p-4"
        onSubmit={e => {
          e.preventDefault()
          setMessage(null)
          startTransition(async () => {
            const r = await saveEmailStyle(style)
            setMessage(r.ok ? { ok: true, text: 'Stile salvato' } : { ok: false, text: r.error })
          })
        }}
      >
        <fieldset disabled={!canEdit} className="min-w-0 space-y-4">
          <div className="space-y-1">
            <Label htmlFor="sender">Nome del mittente</Label>
            <Input id="sender" value={style.senderName} onChange={set('senderName')} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="reply">Email per le risposte</Label>
            <Input id="reply" type="email" value={style.replyTo} onChange={set('replyTo')} placeholder="info@tuaattivita.it" />
            <p className="text-xs text-muted-foreground">Chi risponde a un’email scrive qui.</p>
          </div>
          <div className="space-y-1">
            <Label htmlFor="color">Colore dei pulsanti</Label>
            <div className="flex items-center gap-2">
              <input
                id="color"
                type="color"
                value={/^#[0-9a-f]{6}$/i.test(style.primaryColor) ? style.primaryColor : '#5b45d6'}
                onChange={set('primaryColor')}
                className="size-9 cursor-pointer rounded-lg border border-input bg-card p-1"
              />
              <Input aria-label="Codice del colore" className="w-32" value={style.primaryColor} onChange={set('primaryColor')} />
            </div>
          </div>
          <div className="space-y-1">
            <span className="text-sm font-medium">Logo</span>
            <div className="flex flex-wrap items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- preview of an uploaded image */}
              {style.logoUrl && <img src={style.logoUrl} alt="Logo attuale" className="h-10 max-w-40 rounded border bg-white object-contain p-1" />}
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp"
                aria-label="Scegli il logo"
                className="sr-only"
                onChange={e => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  const form = new FormData()
                  form.set('file', file)
                  startTransition(async () => {
                    const r = await uploadEmailImage(form)
                    if (!r.ok) return setMessage({ ok: false, text: r.error })
                    setStyle(s => ({ ...s, logoUrl: r.data.url }))
                  })
                }}
              />
              <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                {style.logoUrl ? 'Cambia logo' : 'Carica il logo'}
              </Button>
              {style.logoUrl && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setStyle(s => ({ ...s, logoUrl: '' }))}>
                  Togli
                </Button>
              )}
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="footer">Piè di pagina</Label>
            <Textarea id="footer" rows={3} value={style.footerText} onChange={set('footerText')} placeholder={'Via Roma 1, Cagliari\nTel. 070 123456'} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="site">Sito dell’attività</Label>
            <Input id="site" value={style.website} onChange={set('website')} placeholder="https://tuaattivita.it" />
            <p className="text-xs text-muted-foreground">I pulsanti dei modelli pronti portano qui.</p>
          </div>
        </fieldset>
        {message && (
          <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'text-sm' : 'text-sm text-destructive'}>
            {message.text}
          </p>
        )}
        {canEdit && (
          <Button type="submit" disabled={pending}>
            Salva lo stile
          </Button>
        )}
      </form>
      <section aria-label="Anteprima" className="overflow-hidden rounded-xl border bg-card">
        <iframe title="Anteprima dell’email" srcDoc={html} sandbox="" className="h-[560px] w-full bg-white" />
      </section>
    </div>
  )
}
