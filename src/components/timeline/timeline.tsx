'use client'

import { isStage, STAGE_LABEL } from '@/features/stages/stages'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { TimelineEntityType } from '@/db/schema'
import { addNote, deleteNote, loadMoreTimeline, updateNote } from '@/features/timeline/actions'
import { formatDateTime } from '@/lib/format'

export type TimelineEntry = {
  id: string
  kind: string
  occurredAt: string
  actorUserId: string | null
  data: Record<string, unknown>
}

type Data = Record<string, unknown>
const DEAL_TEXT: Record<string, (d: Data) => string> = {
  created: d => `Nuova trattativa “${String(d.title ?? '')}”${d.value ? ` da ${String(d.value)}` : ''}`,
  moved: d => `Trattativa “${String(d.title ?? '')}” passata a “${String(d.stage ?? '')}”`,
  won: d => `Trattativa “${String(d.title ?? '')}” vinta${d.value ? `: ${String(d.value)}` : ''}`,
  lost: d => `Trattativa “${String(d.title ?? '')}” persa${d.reason ? `: ${String(d.reason)}` : ''}`,
  reopened: d => `Trattativa “${String(d.title ?? '')}” riaperta`,
}
const QUOTE_TEXT: Record<string, (d: Data) => string> = {
  sent: d => `Preventivo ${String(d.number ?? '')} inviato${d.to ? ` a ${String(d.to)}` : ''}${d.total ? ` (${String(d.total)})` : ''}`,
  opened: d => `Ha aperto il preventivo ${String(d.number ?? '')}`,
  accepted: d => `Preventivo ${String(d.number ?? '')} accettato`,
  rejected: d => `Preventivo ${String(d.number ?? '')} rifiutato`,
  expired: d => `Preventivo ${String(d.number ?? '')} scaduto`,
  cancelled: d => `Preventivo ${String(d.number ?? '')} annullato`,
}

const STAGE_REASON: Record<string, string> = {
  form: 'ha compilato un modulo',
  deal: 'trattativa aperta',
  order: 'primo ordine',
  loyal: 'terzo ordine',
  automation: 'da un’automazione',
}

const LIST_SOURCE: Record<string, string> = { manual: 'a mano', import: 'import', segment: 'da un segmento', automation: 'da un’automazione', event: 'da un evento' }
const sourceText = (v: unknown) => LIST_SOURCE[String(v)] ?? String(v)

function describe(e: TimelineEntry): string {
  const d = e.data
  switch (e.kind) {
    case 'created':
      return 'Scheda creata'
    case 'updated':
      return 'Dati modificati'
    case 'imported':
      return 'Arrivato da un import'
    case 'merged':
      return 'Unito con un altro contatto'
    case 'company_linked':
      return `Collegato a ${String(d.companyName ?? 'un’azienda')}${d.role ? ` come ${String(d.role)}` : ''}`
    case 'tag_added':
      return `Etichette aggiunte: ${(d.tags as string[] | undefined)?.join(', ') ?? ''}`
    case 'consent_changed':
      return `Consenso ${d.status === 'granted' ? 'dato' : 'revocato'}: ${String(d.purposeLabel ?? d.purpose ?? '')}`
    case 'order':
      return `Ordine di ${String(d.total ?? '')}${d.status === 'pending' ? ' (da ritirare)' : ''}${d.source === 'sito' ? ' dal sito' : ''}`
    case 'points': {
      const delta = Number(d.delta ?? 0)
      return `${String(d.label ?? 'Movimento punti')} (${delta > 0 ? '+' : ''}${delta} punti)`
    }
    case 'loyalty_joined':
      return 'Iscritto alla raccolta punti'
    case 'form':
      return `Ha compilato il modulo${d.formName ? ` “${String(d.formName)}”` : ''} sul sito`
    case 'email_sent':
      return d.automationName
        ? `Ha ricevuto l’email “${String(d.subject ?? '')}” dell’automazione “${String(d.automationName)}”`
        : `Ha ricevuto la campagna “${String(d.campaignName ?? '')}”`
    case 'email_single':
      return `Email inviata: “${String(d.subject ?? '')}”`
    case 'event_status':
      return `${d.status === 'present' ? 'Presente a' : d.status === 'registered' ? 'Iscritto a' : 'Invitato a'} “${String(d.eventName ?? '')}”`
    case 'list_subscribed':
      return `Iscritto alla lista “${String(d.listName ?? '')}”${d.source ? ` (${sourceText(d.source)})` : ''}`
    case 'list_unsubscribed':
      return `Disiscritto dalla lista “${String(d.listName ?? '')}”${d.source ? ` (${String(d.source)})` : ''}`
    case 'deal':
      return DEAL_TEXT[String(d.op)]?.(d) ?? `Trattativa “${String(d.title ?? '')}”`
    case 'quote':
      return QUOTE_TEXT[String(d.op)]?.(d) ?? `Preventivo ${String(d.number ?? '')}`
    case 'contract': {
      const title = `“${String(d.title ?? '')}”`
      const op = String(d.op)
      return op === 'created'
        ? `Contratto ${title} aggiunto`
        : op === 'renewed'
          ? `Contratto ${title} rinnovato fino al ${String(d.endsOn ?? '')}`
          : op === 'cancelled'
            ? `Contratto ${title} disdetto`
            : op === 'expired'
              ? `Contratto ${title} scaduto`
              : `Contratto ${title}`
    }
    case 'stage': {
      const label = (s: unknown) => (isStage(s) ? STAGE_LABEL[s] : String(s ?? ''))
      const why = STAGE_REASON[String(d.reason)]
      return `Fase: da ${label(d.from)} a ${label(d.to)}${why ? ` (${why})` : ''}`
    }
    default:
      return e.kind
  }
}

type Props = {
  entityType: TimelineEntityType
  entityId: string
  initial: TimelineEntry[]
  initialCursor: string | null
  currentUserId: string
  isOwner: boolean
  /** Writing notes needs the edit permission on the record. */
  canWrite?: boolean
}

export function Timeline({ entityType, entityId, initial, initialCursor, currentUserId, isOwner, canWrite = true }: Props) {
  const router = useRouter()
  const [extra, setExtra] = useState<TimelineEntry[]>([])
  const [cursor, setCursor] = useState(initialCursor)
  const [text, setText] = useState('')
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const items = [...initial, ...extra.filter(x => !initial.some(i => i.id === x.id))]

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) {
    setError(null)
    startTransition(async () => {
      const r = await fn()
      if (!r.ok) return setError(r.error ?? 'Errore')
      after?.()
      router.refresh()
    })
  }

  return (
    <section className="space-y-3">
      <h2 className="font-medium">Cronologia</h2>
      {canWrite && (
        <form
          className="space-y-2"
          onSubmit={e => {
            e.preventDefault()
            run(
              () => addNote(entityType, entityId, text),
              () => setText(''),
            )
          }}
        >
          <Textarea aria-label="Nuova nota" placeholder="Scrivi una nota…" rows={2} value={text} onChange={e => setText(e.target.value)} />
          <Button type="submit" size="sm" disabled={pending || !text.trim()}>
            Aggiungi nota
          </Button>
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <ol className="space-y-3 border-l pl-4">
        {items.map(e => {
          const canEdit = canWrite && e.kind === 'note' && (e.actorUserId === currentUserId || isOwner)
          return (
            <li key={e.id} className="relative">
              <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full bg-primary" aria-hidden />
              <p className="text-xs text-muted-foreground">{formatDateTime(e.occurredAt)}</p>
              {e.kind === 'note' ? (
                editing?.id === e.id ? (
                  <div className="space-y-2">
                    <Textarea aria-label="Modifica nota" value={editing.text} onChange={ev => setEditing({ id: e.id, text: ev.target.value })} />
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        disabled={pending}
                        onClick={() =>
                          run(
                            () => updateNote(e.id, editing.text),
                            () => setEditing(null),
                          )
                        }
                      >
                        Salva
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                        Annulla
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-md bg-muted/50 p-2">
                    <p className="text-sm whitespace-pre-wrap">{String(e.data.text ?? '')}</p>
                    {canEdit && (
                      <div className="mt-1 flex gap-1">
                        <Button variant="ghost" size="sm" onClick={() => setEditing({ id: e.id, text: String(e.data.text ?? '') })}>
                          Modifica
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={pending}
                          onClick={() => {
                            if (confirm('Eliminare questa nota?')) run(() => deleteNote(e.id))
                          }}
                        >
                          Elimina
                        </Button>
                      </div>
                    )}
                  </div>
                )
              ) : (
                <>
                  <p className="text-sm">{describe(e)}</p>
                  {e.kind === 'email_sent' && typeof e.data.campaignId === 'string' && (
                    <Link href={`/campagne/${e.data.campaignId}`} className="text-sm underline">
                      Vedi i risultati
                    </Link>
                  )}
                  {e.kind === 'email_single' && typeof e.data.preview === 'string' && e.data.preview && (
                    <p className="mt-1 line-clamp-3 rounded-lg bg-muted p-2 text-sm whitespace-pre-wrap">{e.data.preview}</p>
                  )}
                  {e.kind === 'form' && typeof e.data.message === 'string' && e.data.message && (
                    <p className="mt-1 rounded-lg bg-muted p-2 text-sm whitespace-pre-wrap">{e.data.message}</p>
                  )}
                </>
              )}
            </li>
          )
        })}
      </ol>
      {cursor && (
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const r = await loadMoreTimeline(entityType, entityId, cursor)
              if (r.ok) {
                setExtra(prev => [...prev, ...r.data.items])
                setCursor(r.data.nextCursor)
              }
            })
          }
        >
          Carica altri
        </Button>
      )}
    </section>
  )
}
