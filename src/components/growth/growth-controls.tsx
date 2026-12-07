'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { Copy, Gift, Link2, Loader2, Search, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import type { MarketAreaLevel, SocialChannel, WeeklyPosts } from '@/db/schema'
import { deleteStudy, giveMonth, markGiven, prepareLink, referralCode, requestStudy, saveWeekly } from '@/features/growth/actions'
import { AREA_LEVELS, SECTORS } from '@/features/growth/market'
import { channelLabel, SOCIAL_CHANNELS } from '@/features/social/channels'

const selectClass = 'h-9 rounded-lg border border-input bg-card px-2 text-sm'
const DAYS = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica']

function Message({ msg }: { msg: { ok: boolean; text: string } | null }) {
  if (!msg) return null
  return (
    <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'text-sm text-muted-foreground' : 'text-sm text-destructive'}>
      {msg.text}
    </p>
  )
}

/** "Prepara il collegamento": fields, tag, form and the automation of the tips, made once. */
export function PrepareLinkButton({ ready, privacyUrl }: { ready: boolean; privacyUrl: string | null }) {
  const [pending, start] = useTransition()
  const [url, setUrl] = useState(privacyUrl ?? '')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  return (
    <form
      className="space-y-2"
      onSubmit={e => {
        e.preventDefault()
        start(async () => {
          const r = await prepareLink({ privacyUrl: url })
          setMsg(r.ok ? { ok: true, text: 'Collegamento pronto.' } : { ok: false, text: r.error })
        })
      }}
    >
      {!ready && (
        <div className="max-w-md space-y-1">
          <Label htmlFor="growth-privacy">Indirizzo della tua informativa privacy</Label>
          <Input
            id="growth-privacy"
            value={url}
            onChange={e => setUrl(e.target.value)}
            placeholder="https://tuosito.it/privacy.html"
            required
            maxLength={500}
          />
        </div>
      )}
      <Button type="submit" variant={ready ? 'outline' : 'default'} disabled={pending || (!ready && !url.trim())}>
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Link2 aria-hidden />}
        {ready ? 'Controlla di nuovo il collegamento' : 'Prepara il collegamento'}
      </Button>
      <Message msg={msg} />
    </form>
  )
}

export function CopyValue({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs break-all">{value}</code>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Copia ${label}`}
        onClick={async () => {
          await navigator.clipboard.writeText(value)
          setCopied(true)
        }}
      >
        <Copy aria-hidden />
        {copied ? 'Copiato' : 'Copia'}
      </Button>
    </div>
  )
}

/** A new market study: sector, area and how big the area is. */
export function StudyForm() {
  const [sector, setSector] = useState('ristorante')
  const [osmTag, setOsmTag] = useState('')
  const [area, setArea] = useState('')
  const [level, setLevel] = useState<MarketAreaLevel>('comune')
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={e => {
        e.preventDefault()
        start(async () => {
          setMsg(null)
          const r = await requestStudy({ sector, osmTag, area, areaLevel: level })
          if (!r.ok) return setMsg({ ok: false, text: r.error })
          setMsg({ ok: true, text: 'Studio in coda: di solito ci vuole un paio di minuti.' })
          setArea('')
        })
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="study-sector">Settore</Label>
        <select id="study-sector" className={selectClass} value={sector} onChange={e => setSector(e.target.value)}>
          {Object.entries(SECTORS).map(([k, s]) => (
            <option key={k} value={k}>
              {s.label}
            </option>
          ))}
          <option value="tag">Altro (filtro di OpenStreetMap)</option>
        </select>
      </div>
      {sector === 'tag' && (
        <div className="space-y-1">
          <Label htmlFor="study-tag">Filtro</Label>
          <Input id="study-tag" value={osmTag} onChange={e => setOsmTag(e.target.value)} placeholder="shop=bakery" className="w-40" maxLength={82} />
        </div>
      )}
      <div className="space-y-1">
        <Label htmlFor="study-level">Zona</Label>
        <select id="study-level" className={selectClass} value={level} onChange={e => setLevel(e.target.value as MarketAreaLevel)}>
          {Object.entries(AREA_LEVELS).map(([k, l]) => (
            <option key={k} value={k}>
              {l.label}
            </option>
          ))}
        </select>
      </div>
      <div className="min-w-48 flex-1 space-y-1">
        <Label htmlFor="study-area">Nome della zona</Label>
        <Input
          id="study-area"
          value={area}
          onChange={e => setArea(e.target.value)}
          placeholder={level === 'regione' ? 'Abruzzo' : level === 'provincia' ? 'Chieti' : 'Vasto'}
          required
          maxLength={80}
        />
      </div>
      <Button type="submit" disabled={pending || area.trim().length < 2}>
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Search aria-hidden />}
        Conta
      </Button>
      <div className="w-full">
        <Message msg={msg} />
      </div>
    </form>
  )
}

/** While studies are waiting: the page refreshes by itself every 5 seconds. */
export function StudiesRefresher({ waiting }: { waiting: boolean }) {
  const router = useRouter()
  useEffect(() => {
    if (!waiting) return
    const t = setInterval(() => router.refresh(), 5000)
    return () => clearInterval(t)
  }, [waiting, router])
  return null
}

export function DeleteStudyButton({ id, label }: { id: string; label: string }) {
  const [pending, start] = useTransition()
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={`Elimina lo studio ${label}`}
      disabled={pending}
      onClick={() => start(async () => void (await deleteStudy(id)))}
    >
      <Trash2 aria-hidden />
    </Button>
  )
}

/** The two posts a week: on/off, channels, days, time and link. */
export function WeeklyForm({ initial, canSend }: { initial: WeeklyPosts; canSend: boolean }) {
  const [on, setOn] = useState(initial.on)
  const [channels, setChannels] = useState<SocialChannel[]>(initial.channels as SocialChannel[])
  const [day1, setDay1] = useState(initial.days[0] ?? 2)
  const [day2, setDay2] = useState<number | 0>(initial.days[1] ?? 0)
  const [time, setTime] = useState(initial.time)
  const [link, setLink] = useState(initial.link ?? '')
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const toggle = (c: SocialChannel, v: boolean) => setChannels(cs => (v ? [...cs, c] : cs.filter(x => x !== c)))
  return (
    <form
      className="space-y-4"
      onSubmit={e => {
        e.preventDefault()
        start(async () => {
          setMsg(null)
          const days = [...new Set([day1, day2].filter(d => d > 0))]
          const r = await saveWeekly({ on, channels, days, time, link })
          setMsg(
            r.ok ? { ok: true, text: on ? 'Salvato: i post arrivano ogni lunedì mattina nel calendario social.' : 'Salvato.' } : { ok: false, text: r.error },
          )
        })
      }}
    >
      <div className="flex items-center gap-3">
        <Switch id="weekly-on" aria-label="Prepara due post a settimana" checked={on} onCheckedChange={v => setOn(v)} disabled={!canSend && !on} />
        <Label htmlFor="weekly-on">Prepara due post a settimana</Label>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Canali</legend>
        <div className="flex flex-wrap gap-4">
          {SOCIAL_CHANNELS.filter(c => c !== 'altro').map(c => (
            <label key={c} className="flex items-center gap-2 text-sm">
              <Checkbox aria-label={channelLabel(c)} checked={channels.includes(c)} onCheckedChange={v => toggle(c, !!v)} />
              {channelLabel(c)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="weekly-day1">Primo giorno</Label>
          <select id="weekly-day1" className={selectClass} value={day1} onChange={e => setDay1(Number(e.target.value))}>
            {DAYS.map((d, i) => (
              <option key={d} value={i + 1}>
                {d}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="weekly-day2">Secondo giorno</Label>
          <select id="weekly-day2" className={selectClass} value={day2} onChange={e => setDay2(Number(e.target.value))}>
            <option value={0}>Nessuno</option>
            {DAYS.map((d, i) => (
              <option key={d} value={i + 1}>
                {d}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="weekly-time">Ora</Label>
          <Input id="weekly-time" type="time" value={time} onChange={e => setTime(e.target.value)} className="w-32" required />
        </div>
        <div className="min-w-64 flex-1 space-y-1">
          <Label htmlFor="weekly-link">Link nei post (facoltativo)</Label>
          <Input id="weekly-link" value={link} onChange={e => setLink(e.target.value)} placeholder="https://tuosito.it/analisi.html" maxLength={500} />
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          Salva
        </Button>
        <Message msg={msg} />
      </div>
    </form>
  )
}

/** A gift to give: mark it given, or (Simone's own CRM) add the month to the account of that person. */
export function GiftButtons({ id, canGiveMonth }: { id: string; canGiveMonth: boolean }) {
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  return (
    <div className="flex flex-wrap items-center gap-2">
      {canGiveMonth && (
        <Button
          size="sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await giveMonth(id)
              setMsg(r.ok ? { ok: true, text: `Un mese in regalo aggiunto a ${r.data.account}.` } : { ok: false, text: r.error })
            })
          }
        >
          <Gift aria-hidden />
          Regala il mese
        </Button>
      )}
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await markGiven(id)
            setMsg(r.ok ? { ok: true, text: 'Segnato come dato.' } : { ok: false, text: r.error })
          })
        }
      >
        Segna come dato
      </Button>
      <Message msg={msg} />
    </div>
  )
}

/** On the contact card: the code this person gives to friends. */
export function ReferralCodeBox({ contactId, code, readOnly }: { contactId: string; code: string | null; readOnly: boolean }) {
  const [value, setValue] = useState(code)
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  return (
    <section className="space-y-2">
      <h2 className="font-medium">Passaparola</h2>
      <div className="space-y-2 rounded-xl border bg-card p-3 text-sm">
        {value ? <CopyValue label="Codice" value={value} /> : <p className="text-muted-foreground">Ancora nessun codice per il passaparola.</p>}
        {!value && !readOnly && (
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await referralCode(contactId)
                if (r.ok) setValue(r.data.code)
                else setMsg({ ok: false, text: r.error })
              })
            }
          >
            <Gift aria-hidden />
            Crea il codice
          </Button>
        )}
        <p className="text-xs text-muted-foreground">Chi arriva con questo codice e diventa cliente fa guadagnare a questa persona un mese in regalo.</p>
        <Message msg={msg} />
      </div>
    </section>
  )
}
