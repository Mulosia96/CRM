'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Check, Copy, Download, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { SocialChannel, SocialPostStats } from '@/db/schema/social'
import { backToDraft, deletePost, downloadLinks, markPublished, saveStats, skipPost } from '@/features/social/actions'
import { channelLabel } from '@/features/social/channels'

/** "Copia" next to a text: the person pastes it in the app of the channel. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false)
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setDone(true)
          setTimeout(() => setDone(false), 2000)
        } catch {
          setDone(false)
        }
      }}
    >
      {done ? <Check aria-hidden /> : <Copy aria-hidden />}
      {done ? 'Copiato' : 'Copia'}
      <span className="sr-only"> {label}</span>
      <span className="sr-only" role="status">
        {done ? 'Testo copiato' : ''}
      </span>
    </Button>
  )
}

/** "Scarica tutte": one short signed link per file, opened one after the other. */
export function DownloadAll({ postId, count }: { postId: string; count: number }) {
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  if (count === 0) return null
  return (
    <div className="space-y-1">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null)
            const r = await downloadLinks(postId)
            if (!r.ok) return setError(r.error)
            for (const [i, f] of r.data.entries()) {
              setTimeout(() => {
                const a = document.createElement('a')
                a.href = f.url
                a.download = f.name
                a.rel = 'noopener'
                document.body.appendChild(a)
                a.click()
                a.remove()
              }, i * 400)
            }
          })
        }
      >
        <Download aria-hidden />
        {count === 1 ? 'Scarica il file' : `Scarica tutte (${count})`}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

/** "Segna pubblicato" (with the links, optional) and "Salta" (with a note, optional). */
export function PublishButtons({ id, channels, canSkip = true, onDone }: { id: string; channels: SocialChannel[]; canSkip?: boolean; onDone?: () => void }) {
  const router = useRouter()
  const [open, setOpen] = useState<'publish' | 'skip' | null>(null)
  const [urls, setUrls] = useState<Partial<Record<SocialChannel, string>>>({})
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const close = () => (setOpen(null), setError(null))
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => setOpen('publish')}>
          <Check aria-hidden />
          Segna pubblicato
        </Button>
        {canSkip && (
          <Button type="button" variant="outline" onClick={() => setOpen('skip')}>
            Salta
          </Button>
        )}
      </div>
      <Dialog open={open !== null} onOpenChange={o => !o && close()}>
        <DialogContent className="sm:max-w-md">
          <form
            className="space-y-4"
            onSubmit={e => {
              e.preventDefault()
              start(async () => {
                const r = open === 'skip' ? await skipPost(id, note || null) : await markPublished(id, { urls, note: note || null })
                if (!r.ok) return setError(r.error)
                close()
                onDone?.()
                router.refresh()
              })
            }}
          >
            <DialogHeader>
              <DialogTitle>{open === 'skip' ? 'Salta questo post' : 'Segna pubblicato'}</DialogTitle>
              <DialogDescription>
                {open === 'skip'
                  ? 'Il post resta nel calendario come saltato. Puoi scrivere perché.'
                  : 'Se vuoi, incolla il link del post pubblicato: lo ritrovi qui e nei report.'}
              </DialogDescription>
            </DialogHeader>
            {open === 'publish' &&
              channels.map(c => (
                <div key={c} className="space-y-1.5">
                  <Label htmlFor={`pub-${c}`}>Link su {channelLabel(c)} (facoltativo)</Label>
                  <Input
                    id={`pub-${c}`}
                    inputMode="url"
                    placeholder="https://…"
                    value={urls[c] ?? ''}
                    onChange={e => setUrls(u => ({ ...u, [c]: e.target.value }))}
                  />
                </div>
              ))}
            <div className="space-y-1.5">
              <Label htmlFor="pub-note">Nota (facoltativa)</Label>
              <Input id="pub-note" value={note} maxLength={2000} onChange={e => setNote(e.target.value)} />
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close}>
                Annulla
              </Button>
              <Button type="submit" disabled={pending}>
                {open === 'skip' ? 'Salta' : 'Segna pubblicato'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}

export function PostMoreActions({ id, title, canDraft, canDelete }: { id: string; title: string; canDraft: boolean; canDelete: boolean }) {
  const router = useRouter()
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  if (!canDraft && !canDelete) return null
  return (
    <div className="flex flex-wrap gap-2">
      {canDraft && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await backToDraft(id)
              if (!r.ok) return setError(r.error)
              router.refresh()
            })
          }
        >
          Rimetti in bozza
        </Button>
      )}
      {canDelete && (
        <Button type="button" variant="outline" size="sm" onClick={() => setConfirm(true)}>
          <Trash2 aria-hidden />
          Elimina
        </Button>
      )}
      {error && (
        <p role="alert" className="w-full text-sm text-destructive">
          {error}
        </p>
      )}
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Eliminare “{title}”?</DialogTitle>
            <DialogDescription>Il post sparisce dal calendario con le sue foto e i suoi numeri. Non si torna indietro.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(false)}>
              Annulla
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await deletePost(id)
                  if (!r.ok) return (setError(r.error), setConfirm(false))
                  router.push('/social')
                })
              }
            >
              Elimina
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

const STAT_LABEL: Record<keyof SocialPostStats, string> = { reach: 'Persone raggiunte', likes: 'Mi piace', comments: 'Commenti', shares: 'Condivisioni' }

/** The numbers written by hand after publishing (choice 6A), all optional. */
export function StatsForm({ id, stats, canEdit }: { id: string; stats: SocialPostStats; canEdit: boolean }) {
  const router = useRouter()
  const [v, setV] = useState<Record<string, string>>(Object.fromEntries(Object.entries(stats).map(([k, n]) => [k, String(n)])))
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()
  const keys = Object.keys(STAT_LABEL) as (keyof SocialPostStats)[]
  if (!canEdit)
    return (
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {keys.map(k => (
          <div key={k} className="rounded-lg border p-2">
            <dt className="text-xs text-muted-foreground">{STAT_LABEL[k]}</dt>
            <dd className="font-semibold tabular-nums">{stats[k] ?? '—'}</dd>
          </div>
        ))}
      </dl>
    )
  return (
    <form
      className="space-y-3"
      onSubmit={e => {
        e.preventDefault()
        const input: Record<string, number | null> = {}
        for (const k of keys) {
          const t = (v[k] ?? '').replace(/\./g, '').trim()
          if (t === '') input[k] = null
          else if (!/^\d+$/.test(t)) return setMsg({ ok: false, text: `${STAT_LABEL[k]}: scrivi un numero intero` })
          else input[k] = Number(t)
        }
        start(async () => {
          const r = await saveStats(id, input)
          setMsg(r.ok ? { ok: true, text: 'Numeri salvati' } : { ok: false, text: r.error })
          if (r.ok) router.refresh()
        })
      }}
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {keys.map(k => (
          <div key={k} className="space-y-1.5">
            <Label htmlFor={`st-${k}`}>{STAT_LABEL[k]}</Label>
            <Input id={`st-${k}`} inputMode="numeric" value={v[k] ?? ''} onChange={e => setV(x => ({ ...x, [k]: e.target.value }))} />
          </div>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" variant="outline" disabled={pending}>
          Salva i numeri
        </Button>
        {msg && (
          <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'text-sm' : 'text-sm text-destructive'}>
            {msg.text}
          </p>
        )}
      </div>
    </form>
  )
}
