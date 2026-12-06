'use client'

import { useEffect, useRef, useState } from 'react'
import { Play } from 'lucide-react'
import type { PublicField } from '@/features/sites/form-fields'

// The only parts of a landing page that run in the browser (tappa 13): the form, the countdown and the video,
// which loads only after a click (no request to YouTube or Vimeo before that).

export type FormView = { id: string; fields: PublicField[]; consentText: string | null; requireConsent: boolean; privacyUrl: string | null }

const until = (target: number, now: number) => {
  const s = Math.max(0, Math.floor((target - now) / 1000))
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60, over: s === 0 }
}

/** "Mancano 3 giorni, 4 ore e 12 minuti": the page shows it already drawn; the browser keeps it current. */
export function Countdown({ target, label, ended, initialNow }: { target: string; label: string; ended: string; initialNow?: number }) {
  const t = Date.parse(target)
  const [now, setNow] = useState(() => initialNow ?? Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  const left = until(t, now)
  if (left.over) return <p className="text-center text-lg font-semibold">{ended}</p>
  const parts: [number, string, string][] = [
    [left.d, 'giorno', 'giorni'],
    [left.h, 'ora', 'ore'],
    [left.m, 'minuto', 'minuti'],
    [left.s, 'secondo', 'secondi'],
  ]
  return (
    <div className="space-y-2 text-center">
      {label && <p className="font-medium">{label}</p>}
      {/* A timer is not read aloud every second; the full sentence is there for screen readers. */}
      <div
        role="timer"
        aria-label={`${label} ${parts.map(([n, one, many]) => `${n} ${n === 1 ? one : many}`).join(', ')}`}
        className="flex justify-center gap-3"
      >
        {parts.map(([n, one, many]) => (
          <div key={many} className="min-w-16 rounded-lg border border-current/30 px-2 py-1">
            <div className="text-2xl font-bold tabular-nums" aria-hidden>
              {String(n).padStart(2, '0')}
            </div>
            <div className="text-xs" aria-hidden>
              {n === 1 ? one : many}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/** The video stays a button until the visitor clicks: only then the player of YouTube (no cookies) or Vimeo loads. */
export function VideoEmbed({ provider, id, title }: { provider: 'youtube' | 'vimeo'; id: string; title: string }) {
  const [on, setOn] = useState(false)
  const name = title || 'Video'
  if (on)
    return (
      <div className="aspect-video w-full overflow-hidden rounded-lg">
        <iframe
          className="size-full"
          title={name}
          src={provider === 'youtube' ? `https://www.youtube-nocookie.com/embed/${id}?autoplay=1` : `https://player.vimeo.com/video/${id}?autoplay=1&dnt=1`}
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
        />
      </div>
    )
  return (
    <button
      type="button"
      onClick={() => setOn(true)}
      className="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-current/40 outline-none focus-visible:ring-4 focus-visible:ring-current/50"
    >
      <Play className="size-12" aria-hidden />
      <span className="font-semibold">Guarda il video: {name}</span>
      <span className="text-xs">Il video si carica da {provider === 'youtube' ? 'YouTube' : 'Vimeo'} solo quando lo apri.</span>
    </button>
  )
}

const inputClass = 'w-full rounded-md border border-input bg-card px-3 py-2 text-card-foreground'

/** The form of the page: the same checks and the same address as the form pasted in a site. */
export function LandingForm({
  form,
  button,
  pageId,
  preview,
  anchor,
  turnstileKey,
}: {
  form: FormView
  button: string
  pageId?: string
  preview?: boolean
  anchor?: boolean
  turnstileKey?: string | null
}) {
  const shownAt = useRef(0)
  const [status, setStatus] = useState<{ kind: 'idle' | 'sending' | 'error' | 'done'; text: string }>({ kind: 'idle', text: '' })
  useEffect(() => {
    shownAt.current = Date.now()
    if (turnstileKey && !preview && !document.getElementById('crm-turnstile')) {
      const s = document.createElement('script')
      s.id = 'crm-turnstile'
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js'
      s.async = true
      document.head.appendChild(s)
    }
  }, [turnstileKey, preview])
  const base = `lf-${form.id.slice(0, 8)}`

  if (status.kind === 'done')
    return (
      <p role="status" id={anchor ? 'modulo' : undefined} className="rounded-lg bg-card p-4 text-center font-medium text-card-foreground">
        {status.text}
      </p>
    )

  return (
    <form
      id={anchor ? 'modulo' : undefined}
      noValidate
      className="space-y-3 rounded-lg bg-card p-4 text-left text-card-foreground shadow-sm"
      onSubmit={async e => {
        e.preventDefault()
        if (preview) return setStatus({ kind: 'error', text: 'Questa è l’anteprima: il modulo si invia dalla pagina pubblicata.' })
        const el = e.currentTarget
        const data = new FormData(el)
        if (form.requireConsent && form.consentText && !data.get('consentEmail'))
          return setStatus({ kind: 'error', text: 'Per inviare il modulo serve il consenso.' })
        const values: Record<string, string | boolean> = {}
        for (const f of form.fields) values[f.key] = f.input === 'checkbox' ? data.get(f.key) === 'on' : String(data.get(f.key) ?? '')
        setStatus({ kind: 'sending', text: 'Invio in corso…' })
        try {
          const r = await fetch(`/api/forms/${form.id}/submit`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              values,
              website: String(data.get('website') ?? ''),
              consentEmail: data.get('consentEmail') === 'on',
              t: Date.now() - shownAt.current,
              pageId,
              source: new URLSearchParams(window.location.search).get('utm_source') ?? undefined,
              turnstile: String(data.get('cf-turnstile-response') ?? '') || undefined,
            }),
          })
          const j = await r.json()
          if (!r.ok) return setStatus({ kind: 'error', text: j?.error ?? 'Invio non riuscito, riprova.' })
          if (j.redirectUrl) {
            window.location.href = j.redirectUrl
            return
          }
          setStatus({ kind: 'done', text: j.message })
        } catch {
          setStatus({ kind: 'error', text: 'Invio non riuscito: controlla la connessione e riprova.' })
        }
      }}
    >
      {form.fields.map((f, i) => {
        const id = `${base}-${i}`
        const help = f.help ? `${id}-help` : undefined
        const label = (
          <>
            {f.label}
            {f.required && <span aria-hidden> *</span>}
          </>
        )
        const common = { id, name: f.key, required: f.required, 'aria-describedby': help }
        if (f.input === 'checkbox')
          return (
            <div key={f.key}>
              <label htmlFor={id} className="flex items-start gap-2">
                <input type="checkbox" {...common} className="mt-1 size-4" />
                <span>{label}</span>
              </label>
              {help && (
                <p id={help} className="text-sm text-muted-foreground">
                  {f.help}
                </p>
              )}
            </div>
          )
        return (
          <div key={f.key} className="space-y-1">
            <label htmlFor={id} className="block text-sm font-medium">
              {label}
            </label>
            {f.input === 'textarea' ? (
              <textarea {...common} rows={4} className={inputClass} />
            ) : f.input === 'select' ? (
              <select {...common} className={inputClass} defaultValue="">
                <option value="">Scegli…</option>
                {f.options?.map(o => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            ) : (
              <input {...common} type={f.input} autoComplete={f.autocomplete} className={inputClass} />
            )}
            {help && (
              <p id={help} className="text-sm text-muted-foreground">
                {f.help}
              </p>
            )}
          </div>
        )
      })}
      <div aria-hidden="true" className="absolute -left-[10000px] size-px overflow-hidden">
        <label>
          Lascia vuoto questo campo
          <input name="website" type="text" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      {form.consentText && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="consentEmail" className="mt-0.5 size-4" />
          <span>{form.consentText}</span>
        </label>
      )}
      {form.privacyUrl && (
        <p className="text-sm text-muted-foreground">
          Inviando il modulo dichiari di aver letto l’
          <a href={form.privacyUrl} target="_blank" rel="noopener" className="text-foreground underline">
            informativa sulla privacy
          </a>
          .
        </p>
      )}
      {turnstileKey && !preview && <div className="cf-turnstile" data-sitekey={turnstileKey} />}
      <button
        type="submit"
        disabled={status.kind === 'sending'}
        className="w-full rounded-lg px-4 py-2.5 font-semibold outline-none focus-visible:ring-4 focus-visible:ring-ring disabled:opacity-70"
        style={{ background: 'var(--lp-brand)', color: 'var(--lp-on-brand)' }}
      >
        {button}
      </button>
      <p role="status" aria-live="polite" className={status.kind === 'error' ? 'text-sm font-medium text-destructive' : 'text-sm'}>
        {status.kind === 'idle' ? '' : status.text}
      </p>
    </form>
  )
}
