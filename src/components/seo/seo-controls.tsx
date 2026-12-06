'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { Loader2, Mail, RefreshCw, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { deleteSite, rescanSite, scanStatus, sendSeoReport, setSiteMonthly, startAnalysis } from '@/features/seo/actions'

/** "Nuova analisi": the address (and, from a company page, the company); then the page of the site. */
export function NewAnalysisForm({ companyId, defaultUrl, compact }: { companyId?: string; defaultUrl?: string; compact?: boolean }) {
  const router = useRouter()
  const [url, setUrl] = useState(defaultUrl ?? '')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const id = companyId ? `seo-url-${companyId}` : 'seo-url'
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={e => {
        e.preventDefault()
        startTransition(async () => {
          setError(null)
          const r = await startAnalysis({ url, companyId: companyId ?? null })
          if (!r.ok) return setError(r.error)
          router.push(`/seo/${r.data.siteId}`)
        })
      }}
    >
      <div className={compact ? 'min-w-0 flex-1 space-y-1' : 'min-w-64 flex-1 space-y-1'}>
        <Label htmlFor={id}>Indirizzo del sito</Label>
        <Input
          id={id}
          value={url}
          onChange={e => setUrl(e.target.value)}
          placeholder="www.esempio.it"
          inputMode="url"
          autoComplete="url"
          required
          maxLength={2000}
        />
      </div>
      <Button type="submit" disabled={pending || !url.trim()}>
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Search aria-hidden />}
        Analizza il sito
      </Button>
      {error && (
        <p role="alert" className="w-full text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  )
}

/** While the worker analyses the site: a line that says so, then the page reloads by itself. */
export function ScanWaiter({ scanId, status }: { scanId: string; status: 'queued' | 'running' }) {
  const router = useRouter()
  const [now, setNow] = useState(status)
  useEffect(() => {
    let stop = false
    const timer = setInterval(async () => {
      const r = await scanStatus(scanId)
      if (stop || !r.ok) return
      if (r.data.status === 'done' || r.data.status === 'failed') {
        clearInterval(timer)
        router.refresh()
      } else setNow(r.data.status)
    }, 3000)
    return () => {
      stop = true
      clearInterval(timer)
    }
  }, [scanId, router])
  return (
    <p role="status" className="flex items-center gap-2 rounded-xl border bg-card p-3 text-sm">
      <Loader2 className="size-4 animate-spin" aria-hidden />
      {now === 'queued'
        ? 'Analisi in coda: parte tra poco.'
        : 'Analisi in corso: il CRM sta guardando le pagine del sito una alla volta. Di solito ci vogliono uno o due minuti, la pagina si aggiorna da sola.'}
    </p>
  )
}

export function SiteControls({
  id,
  host,
  monthly,
  busy,
  canEdit,
  canDelete,
  canSend,
  emailDraft,
}: {
  id: string
  host: string
  monthly: boolean
  busy: boolean
  canEdit: boolean
  canDelete: boolean
  canSend: boolean
  emailDraft: { to: string; subject: string; text: string } | null
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [mailOpen, setMailOpen] = useState(false)
  const [mail, setMail] = useState(emailDraft ?? { to: '', subject: '', text: '' })

  const run = (f: () => Promise<{ ok: boolean; error?: string }>, message: string, after?: () => void) =>
    startTransition(async () => {
      setError(null)
      setDone(null)
      const r = await f()
      if (!r.ok) return setError(r.error ?? 'Non è andata')
      setDone(message)
      after?.()
      router.refresh()
    })

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {canEdit && (
          <Button type="button" size="sm" disabled={pending || busy} onClick={() => run(() => rescanSite(id), 'Analisi in coda')}>
            <RefreshCw aria-hidden />
            Analizza di nuovo
          </Button>
        )}
        {canSend && emailDraft && (
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setMailOpen(true)}>
            <Mail aria-hidden />
            Manda al cliente
          </Button>
        )}
        {canDelete && (
          <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setDeleteOpen(true)}>
            Smetti di seguire
          </Button>
        )}
      </div>
      {canEdit && (
        <div className="flex items-center gap-2 text-sm">
          <Switch
            // Base UI moves the id to its hidden input, so the name goes on the button itself.
            aria-labelledby={`seo-monthly-${id}`}
            checked={monthly}
            disabled={pending}
            onCheckedChange={v => run(() => setSiteMonthly(id, v), v ? 'Si rianalizza ogni mese' : 'Non si rianalizza più da solo')}
          />
          <span id={`seo-monthly-${id}`}>Analizza di nuovo ogni mese e avvisami se peggiora</span>
        </div>
      )}
      <p role="status" className="text-sm">
        {done}
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <Dialog open={mailOpen} onOpenChange={setMailOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Manda l’analisi al cliente</DialogTitle>
            <DialogDescription>Parte un’email con il PDF dell’ultima analisi allegato, con il logo e i dati della tua attività.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="seo-mail-to">A</Label>
            <Input id="seo-mail-to" type="email" value={mail.to} onChange={e => setMail({ ...mail, to: e.target.value })} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="seo-mail-subject">Oggetto</Label>
            <Input id="seo-mail-subject" value={mail.subject} onChange={e => setMail({ ...mail, subject: e.target.value })} maxLength={200} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="seo-mail-text">Messaggio</Label>
            <Textarea id="seo-mail-text" value={mail.text} onChange={e => setMail({ ...mail, text: e.target.value })} rows={8} maxLength={10000} />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setMailOpen(false)}>
              Lascia stare
            </Button>
            <Button
              type="button"
              disabled={pending || !mail.to.trim()}
              onClick={() =>
                run(
                  () => sendSeoReport(id, mail),
                  `Email con l’analisi in partenza verso ${mail.to}`,
                  () => setMailOpen(false),
                )
              }
            >
              Manda
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Smettere di seguire {host}?</DialogTitle>
            <DialogDescription>Il sito sparisce dall’elenco con tutte le sue analisi e non si rianalizza più ogni mese.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setDeleteOpen(false)}>
              Lascia stare
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const r = await deleteSite(id)
                  if (!r.ok) return setError(r.error)
                  router.push('/seo')
                })
              }
            >
              Smetti di seguire
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
