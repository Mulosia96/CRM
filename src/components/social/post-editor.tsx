'use client'

import { useRouter } from 'next/navigation'
import { useMemo, useRef, useState, useTransition } from 'react'
import { AlertTriangle, ArrowLeft, Crop, ImagePlus, Loader2, Trash2, X } from 'lucide-react'
import { createSupabaseBrowserClient } from '@/lib/supabase/browser'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { SocialChannel } from '@/db/schema/social'
import { addProductPhoto, confirmMedia, createPost, deleteMedia, moveMedia, prepareMediaUpload, updatePost } from '@/features/social/actions'
import {
  CHANNELS,
  channelIssues,
  channelLabel,
  countHashtags,
  isPhoto,
  isVideo,
  mediaProblem,
  personalDataIn,
  SOCIAL_CHANNELS,
  textFor,
  textLength,
} from '@/features/social/channels'
import { cn } from '@/lib/utils'
import { ChannelBadge } from './channel-badge'
import { CropDialog } from './crop-dialog'
import { PostPreview, type PreviewMedia } from './post-preview'
import { SocialAiPanel } from './ai-panel'

export type PostFormValues = {
  title: string
  channels: SocialChannel[]
  body: string
  channelTexts: Partial<Record<SocialChannel, string>>
  link: string
  landingPageId: string | null
  scheduledAt: string
  ownerUserId: string | null
  eventId: string | null
  occasion: { key: string; name: string; date: string } | null
  productId: string | null
  status: 'draft' | 'scheduled' | 'published' | 'skipped'
}

export type EditorMedia = { id: string; name: string; contentType: string; url: string | null; width: number | null; height: number | null }

type Pending = { key: string; file: File; url: string; width: number | null; height: number | null }

const selectClass = 'h-9 w-full rounded-lg border border-input bg-card px-2 text-sm'

async function dims(file: File): Promise<{ width: number | null; height: number | null }> {
  if (!isPhoto(file.type)) return { width: null, height: null }
  try {
    const b = await createImageBitmap(file)
    const d = { width: b.width, height: b.height }
    b.close()
    return d
  } catch {
    return { width: null, height: null }
  }
}

/** Sends one file straight to the private bucket (step 1 and 2 of the service): also a video of 100 MB. */
async function uploadFile(postId: string, file: File, d: { width: number | null; height: number | null }): Promise<string | null> {
  const meta = { name: file.name || 'foto.jpg', type: file.type, size: file.size, width: d.width, height: d.height }
  const prep = await prepareMediaUpload(postId, meta)
  if (!prep.ok) return prep.error
  const { error } = await createSupabaseBrowserClient()
    .storage.from('social-media')
    .uploadToSignedUrl(prep.data.path, prep.data.token, file, { contentType: file.type })
  if (error) return 'Il file non si è caricato: controlla la connessione e riprova.'
  const done = await confirmMedia(postId, prep.data.path, meta)
  return done.ok ? null : done.error
}

const NO_MEDIA: EditorMedia[] = []

/** New or changed post (tappa 16, Task 1): channels, text (also per channel), photos or a video, link, day and time. */
export function PostEditor({
  postId,
  initial,
  media: initialMedia = NO_MEDIA,
  members,
  events,
  products,
  pages,
  business,
  canSend,
  aiEnabled,
  siteBase,
}: {
  postId?: string
  initial: PostFormValues
  media?: EditorMedia[]
  members: { userId: string; email: string }[]
  events: { id: string; name: string; startsOn: string }[]
  products: { id: string; name: string; hasPhoto: boolean }[]
  pages: { id: string; name: string; path: string }[]
  business: { name: string; emails: string[]; phones: string[] }
  canSend: boolean
  aiEnabled: boolean
  siteBase: string
}) {
  const router = useRouter()
  const [v, setV] = useState(initial)
  const [media, setMedia] = useState(initialMedia)
  // After an upload the page reloads its data: the files shown follow the server, the text being written stays.
  const [seen, setSeen] = useState(initialMedia)
  if (seen !== initialMedia) {
    setSeen(initialMedia)
    setMedia(initialMedia)
  }
  const [pending, setPending] = useState<Pending[]>([])
  const [tab, setTab] = useState<SocialChannel | 'all'>('all')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [crop, setCrop] = useState<{ key: string; url: string; name: string; type: string } | null>(null)
  const [isPending, startTransition] = useTransition()
  const fileInput = useRef<HTMLInputElement>(null)
  const set = (patch: Partial<PostFormValues>) => setV(x => ({ ...x, ...patch }))
  const working = isPending || busy !== null
  const published = v.status === 'published' || v.status === 'skipped'

  const allMedia = useMemo(
    () => [
      ...media.map(m => ({ key: m.id, contentType: m.contentType, width: m.width, height: m.height, url: m.url, name: m.name, saved: true })),
      ...pending.map(p => ({ key: p.key, contentType: p.file.type, width: p.width, height: p.height, url: p.url, name: p.file.name, saved: false })),
    ],
    [media, pending],
  )
  const preview: PreviewMedia[] = allMedia.map(m => ({ key: m.key, url: m.url, video: isVideo(m.contentType), name: m.name }))
  const link = v.landingPageId ? `${siteBase}${pages.find(p => p.id === v.landingPageId)?.path ?? ''}` : v.link.trim() || null
  const issues = channelIssues({ channels: v.channels, body: v.body, channelTexts: v.channelTexts, media: allMedia, link })
  const personal = personalDataIn([v.body, ...Object.values(v.channelTexts)].join('\n'), business)
  const current = tab === 'all' ? null : tab
  const text = current ? textFor(current, v.body, v.channelTexts) : v.body
  const own = current ? v.channelTexts[current] !== undefined : false

  function setText(t: string) {
    if (!current) return set({ body: t })
    set({ channelTexts: { ...v.channelTexts, [current]: t } })
  }

  function toggleChannel(c: SocialChannel, on: boolean) {
    const channels = on ? SOCIAL_CHANNELS.filter(x => x === c || v.channels.includes(x)) : v.channels.filter(x => x !== c)
    set({ channels })
    if (!on && tab === c) setTab('all')
  }

  async function addFiles(list: FileList | null) {
    if (!list) return
    setError(null)
    let acc = allMedia.map(m => ({ contentType: m.contentType }))
    const add: Pending[] = []
    for (const file of Array.from(list)) {
      const problem = mediaProblem({ type: file.type, size: file.size }, acc)
      if (problem) {
        setError(`${file.name}: ${problem}`)
        break
      }
      const d = await dims(file)
      add.push({ key: `new-${crypto.randomUUID()}`, file, url: URL.createObjectURL(file), ...d })
      acc = [...acc, { contentType: file.type }]
    }
    if (add.length === 0) return
    if (!postId) return setPending(p => [...p, ...add])
    // A saved post: the files go up at once.
    setBusy('Carico i file…')
    for (const p of add) {
      const err = await uploadFile(postId, p.file, p)
      if (err) {
        setError(`${p.file.name}: ${err}`)
        break
      }
    }
    setBusy(null)
    router.refresh()
    setTimeout(() => router.refresh(), 300)
  }

  function removeMedia(key: string) {
    const p = pending.find(x => x.key === key)
    if (p) return setPending(list => list.filter(x => x.key !== key))
    if (!postId) return
    startTransition(async () => {
      const r = await deleteMedia(postId, key)
      if (!r.ok) return setError(r.error)
      setMedia(list => list.filter(m => m.id !== key))
    })
  }

  function first(key: string) {
    if (pending.some(p => p.key === key)) return setPending(list => [...list.filter(x => x.key === key), ...list.filter(x => x.key !== key)])
    if (!postId) return
    const order = [key, ...media.filter(m => m.id !== key).map(m => m.id)]
    setMedia(list => order.map(id => list.find(m => m.id === id)!))
    startTransition(async () => {
      const r = await moveMedia(postId, order)
      if (!r.ok) setError(r.error)
    })
  }

  async function cropped(file: File) {
    const target = crop
    setCrop(null)
    if (!target) return
    const d = await dims(file)
    const p = pending.find(x => x.key === target.key)
    if (p) return setPending(list => list.map(x => (x.key === target.key ? { ...x, file, url: URL.createObjectURL(file), ...d } : x)))
    if (!postId) return
    setBusy('Salvo la foto ritagliata…')
    const err = await uploadFile(postId, file, d)
    if (!err) await deleteMedia(postId, target.key)
    setBusy(null)
    if (err) return setError(err)
    router.refresh()
  }

  function productPhoto() {
    if (!postId || !v.productId) return
    startTransition(async () => {
      const r = await addProductPhoto(postId, v.productId!)
      if (!r.ok) return setError(r.error)
      router.refresh()
    })
  }

  function save(status: 'draft' | 'scheduled') {
    setError(null)
    const input = {
      title: v.title,
      channels: v.channels,
      body: v.body,
      channelTexts: v.channelTexts,
      link: v.landingPageId ? null : v.link.trim() || null,
      landingPageId: v.landingPageId,
      scheduledAt: v.scheduledAt || null,
      status,
      ownerUserId: v.ownerUserId,
      eventId: v.eventId,
      occasion: v.occasion,
      productId: v.productId,
    }
    startTransition(async () => {
      const r = postId ? await updatePost(postId, input) : await createPost(input)
      if (!r.ok) return setError(r.error)
      const id = postId ?? (r.data as { id: string }).id
      if (!postId && pending.length > 0) {
        setBusy('Carico i file…')
        for (const p of pending) {
          const err = await uploadFile(id, p.file, p)
          if (err) {
            setBusy(null)
            router.push(`/social/${id}/modifica`)
            return setError(`${p.file.name}: ${err}`)
          }
        }
        setBusy(null)
      }
      router.push(`/social/${id}`)
      router.refresh()
    })
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <form
        onSubmit={e => {
          e.preventDefault()
          save(published ? 'scheduled' : v.status === 'scheduled' && canSend ? 'scheduled' : 'draft')
        }}
        className="space-y-6"
      >
        <fieldset className="space-y-4">
          <legend className="mb-2 font-semibold">Il post</legend>
          <div className="space-y-1.5">
            <Label htmlFor="sp-title">Titolo (lo vedi solo tu)</Label>
            <Input
              id="sp-title"
              value={v.title}
              onChange={e => set({ title: e.target.value })}
              placeholder="Per esempio “Black Friday: sconti”"
              required
              maxLength={160}
            />
          </div>
          <div role="group" aria-labelledby="sp-channels-label" className="space-y-1.5">
            <p id="sp-channels-label" className="text-sm font-medium">
              Canali
            </p>
            <div className="flex flex-wrap gap-2">
              {SOCIAL_CHANNELS.map(c => (
                <label
                  key={c}
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm',
                    v.channels.includes(c) && 'border-primary bg-primary/10',
                  )}
                >
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={v.channels.includes(c)}
                    onChange={e => toggleChannel(c, e.target.checked)}
                  />
                  {channelLabel(c)}
                </label>
              ))}
            </div>
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="mb-2 font-semibold">Il testo</legend>
          {v.channels.length > 1 && (
            <div role="tablist" aria-label="Testo per canale" className="flex flex-wrap gap-1 text-sm">
              {(['all', ...v.channels] as const).map(t => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={tab === t}
                  onClick={() => setTab(t)}
                  className={cn('rounded-md border px-2 py-1', tab === t ? 'bg-muted font-medium' : 'bg-card')}
                >
                  {t === 'all' ? 'Per tutti' : channelLabel(t)}
                  {t !== 'all' && v.channelTexts[t] !== undefined && <span className="ml-1 text-xs text-muted-foreground">(suo)</span>}
                </button>
              ))}
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="sp-body">{current ? `Testo per ${channelLabel(current)}` : 'Testo'}</Label>
            <Textarea
              id="sp-body"
              rows={8}
              value={text}
              onChange={e => setText(e.target.value)}
              readOnly={!!current && !own}
              aria-describedby="sp-body-count"
              className={cn(current && !own && 'bg-muted')}
            />
            <div id="sp-body-count" className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                {textLength(text)} caratteri{current ? ` su ${CHANNELS[current].maxText}` : ''} · {countHashtags(text)} hashtag
              </span>
              {current &&
                (own ? (
                  <button
                    type="button"
                    className="underline"
                    onClick={() => {
                      const rest = { ...v.channelTexts }
                      delete rest[current]
                      set({ channelTexts: rest })
                    }}
                  >
                    Torna al testo per tutti
                  </button>
                ) : (
                  <button type="button" className="underline" onClick={() => set({ channelTexts: { ...v.channelTexts, [current]: v.body } })}>
                    Cambia il testo solo per {channelLabel(current)}
                  </button>
                ))}
            </div>
          </div>
          {aiEnabled && (
            <SocialAiPanel
              channels={v.channels}
              body={v.body}
              onUse={t => set({ body: t })}
              onAdapt={texts => set({ channelTexts: { ...v.channelTexts, ...texts } })}
            />
          )}
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="mb-2 font-semibold">Foto o video</legend>
          <p className="text-sm text-muted-foreground">
            Fino a 10 foto (JPEG, PNG o WebP, 10 MB l’una) oppure un video MP4 fino a 100 MB. La prima foto è la copertina.
          </p>
          {allMedia.length > 0 && (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Foto e video del post">
              {allMedia.map((m, i) => (
                <li key={m.key} className="overflow-hidden rounded-lg border bg-card">
                  <div className="aspect-square bg-muted">
                    {m.url && isPhoto(m.contentType) ? (
                      // eslint-disable-next-line @next/next/no-img-element -- signed links and local previews
                      <img src={m.url} alt={m.name} className="size-full object-cover" />
                    ) : (
                      <div className="flex size-full items-center justify-center p-2 text-center text-xs break-all text-muted-foreground">{m.name}</div>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1 p-1">
                    {isPhoto(m.contentType) && m.url && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={working}
                        onClick={() => setCrop({ key: m.key, url: m.url!, name: m.name, type: m.contentType })}
                      >
                        <Crop aria-hidden />
                        <span className="sr-only">Ritaglia {m.name}</span>
                      </Button>
                    )}
                    {i > 0 && (
                      <Button type="button" size="sm" variant="ghost" disabled={working} onClick={() => first(m.key)}>
                        <ArrowLeft aria-hidden />
                        <span className="sr-only">Metti {m.name} per prima</span>
                      </Button>
                    )}
                    <Button type="button" size="sm" variant="ghost" disabled={working} onClick={() => removeMedia(m.key)}>
                      <Trash2 aria-hidden />
                      <span className="sr-only">Togli {m.name}</span>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileInput}
              id="sp-files"
              type="file"
              className="sr-only"
              tabIndex={-1}
              aria-label="Scegli foto o video"
              multiple
              accept="image/jpeg,image/png,image/webp,video/mp4"
              onChange={e => {
                void addFiles(e.target.files)
                e.target.value = ''
              }}
            />
            <Button type="button" variant="outline" size="sm" disabled={working} onClick={() => fileInput.current?.click()}>
              <ImagePlus aria-hidden />
              Aggiungi foto o video
            </Button>
            {postId && v.productId && products.find(p => p.id === v.productId)?.hasPhoto && (
              <Button type="button" variant="outline" size="sm" disabled={working} onClick={productPhoto}>
                Usa la foto del prodotto
              </Button>
            )}
          </div>
          {busy && (
            <p role="status" className="flex items-center gap-2 text-sm">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              {busy}
            </p>
          )}
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="mb-2 font-semibold">Link, data e collegamenti</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sp-page">Landing page del CRM</Label>
              <select id="sp-page" className={selectClass} value={v.landingPageId ?? ''} onChange={e => set({ landingPageId: e.target.value || null })}>
                <option value="">Nessuna</option>
                {pages.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sp-link">Oppure un altro link</Label>
              <Input
                id="sp-link"
                value={v.link}
                disabled={!!v.landingPageId}
                onChange={e => set({ link: e.target.value })}
                placeholder="https://…"
                inputMode="url"
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Al link il CRM aggiunge da solo da quale canale arriva la visita (utm), così nei report vedi cosa ha funzionato.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sp-when">Giorno e ora</Label>
              <Input id="sp-when" type="datetime-local" value={v.scheduledAt} onChange={e => set({ scheduledAt: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sp-owner">Chi lo pubblica</Label>
              <select id="sp-owner" className={selectClass} value={v.ownerUserId ?? ''} onChange={e => set({ ownerUserId: e.target.value || null })}>
                <option value="">Nessuno</option>
                {members.map(m => (
                  <option key={m.userId} value={m.userId}>
                    {m.email}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sp-event">Evento</Label>
              <select id="sp-event" className={selectClass} value={v.eventId ?? ''} onChange={e => set({ eventId: e.target.value || null })}>
                <option value="">Nessuno</option>
                {events.map(e => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sp-product">Prodotto</Label>
              <select id="sp-product" className={selectClass} value={v.productId ?? ''} onChange={e => set({ productId: e.target.value || null })}>
                <option value="">Nessuno</option>
                {products.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {v.occasion && (
            <p className="flex items-center gap-2 text-sm">
              Per l’occasione: <span className="font-medium">{v.occasion.name}</span>
              <button type="button" className="inline-flex items-center rounded p-1 hover:bg-muted" onClick={() => set({ occasion: null })}>
                <X className="size-4" aria-hidden />
                <span className="sr-only">Togli l’occasione</span>
              </button>
            </p>
          )}
        </fieldset>

        {(issues.length > 0 || personal.length > 0) && (
          <section aria-labelledby="sp-checks" className="space-y-1 rounded-xl border border-warning/60 bg-card p-3 text-sm">
            <h2 id="sp-checks" className="flex items-center gap-2 font-medium">
              <AlertTriangle className="size-4 text-warning" aria-hidden />
              Da controllare
            </h2>
            <ul className="space-y-1">
              {personal.length > 0 && (
                <li>
                  Nel testo ci sono dati che non sono della tua attività: <span className="font-medium">{personal.join(', ')}</span>. Un post è pubblico:
                  controlla che vadano davvero.
                </li>
              )}
              {issues.map(i => (
                <li key={`${i.channel}-${i.code}`} className="flex items-start gap-2">
                  <ChannelBadge channel={i.channel} />
                  <span>
                    {i.text}
                    {i.level === 'error' && <span className="sr-only"> (da sistemare prima di pubblicare)</span>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          {published ? (
            <Button type="submit" disabled={working}>
              Salva
            </Button>
          ) : (
            <>
              {canSend && (
                <Button type="button" disabled={working} onClick={() => save('scheduled')}>
                  {v.status === 'scheduled' ? 'Salva' : 'Programma'}
                </Button>
              )}
              <Button
                type="button"
                variant={canSend ? 'outline' : 'default'}
                disabled={working || (v.status === 'scheduled' && !canSend)}
                onClick={() => save('draft')}
              >
                {v.status === 'scheduled' ? 'Rimetti in bozza' : 'Salva bozza'}
              </Button>
            </>
          )}
        </div>
        {!canSend && <p className="text-xs text-muted-foreground">Puoi scrivere le bozze: a programmarle ci pensa chi pubblica.</p>}
      </form>

      <aside aria-labelledby="sp-preview" className="space-y-3">
        <h2 id="sp-preview" className="font-semibold">
          Anteprima
        </h2>
        {v.channels.length === 0 ? (
          <p className="text-sm text-muted-foreground">Scegli un canale per vedere l’anteprima.</p>
        ) : (
          (current ? [current] : v.channels).map(c => (
            <div key={c} className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">{channelLabel(c)}</p>
              <PostPreview channel={c} text={textFor(c, v.body, v.channelTexts)} media={preview} link={link} business={business.name} postId={postId} />
            </div>
          ))
        )}
      </aside>

      {crop && (
        <CropDialog source={crop} onCancel={() => setCrop(null)} onDone={f => void cropped(f)} suggested={v.channels.includes('instagram') ? '4:5' : '1:1'} />
      )}
    </div>
  )
}
