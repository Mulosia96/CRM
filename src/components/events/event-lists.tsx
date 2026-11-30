'use client'

import { useRouter } from 'next/navigation'
import { useId, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { inviteToEvent, setEventList } from '@/features/events/actions'

type Choice = { id: string; name: string }
const SELECT = 'h-9 w-full rounded-lg border border-input bg-card px-2 text-sm'

/**
 * Liste ed eventi (plan tappa 10, Task 7): invite at once the people of a list or a segment, and choose the list
 * where who signs up or comes to the event enters.
 */
export function EventLists({
  eventId,
  joinListId,
  lists,
  segments,
  canInvite,
  canChooseList,
}: {
  eventId: string
  joinListId: string | null
  lists: Choice[]
  segments: Choice[]
  canInvite: boolean
  canChooseList: boolean
}) {
  const id = useId()
  const router = useRouter()
  const [source, setSource] = useState('')
  const [join, setJoin] = useState(joinListId ?? '')
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const [pending, startTransition] = useTransition()

  function invite() {
    const [kind, sourceId] = source.split(':')
    if (!sourceId) return
    startTransition(async () => {
      const r = await inviteToEvent(eventId, kind === 'list' ? { listId: sourceId } : { segmentId: sourceId })
      if (!r.ok) return setMessage({ text: r.error, error: true })
      const { added, already } = r.data
      setMessage({
        text: `${added === 1 ? '1 persona invitata' : `${added.toLocaleString('it-IT')} persone invitate`}${already ? `, ${already.toLocaleString('it-IT')} c’erano già` : ''}.`,
        error: false,
      })
      setSource('')
      router.refresh()
    })
  }

  return (
    <div className="space-y-4">
      {canInvite && (lists.length > 0 || segments.length > 0) && (
        <div className="space-y-2">
          <label htmlFor={`${id}-from`} className="text-sm font-medium">
            Invita da una lista o da un segmento
          </label>
          <div className="flex gap-2">
            <select id={`${id}-from`} className={SELECT} value={source} disabled={pending} onChange={e => setSource(e.target.value)}>
              <option value="">Scegli…</option>
              {lists.length > 0 && (
                <optgroup label="Mailing list (chi è iscritto)">
                  {lists.map(l => (
                    <option key={l.id} value={`list:${l.id}`}>
                      {l.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {segments.length > 0 && (
                <optgroup label="Segmenti di persone">
                  {segments.map(s => (
                    <option key={s.id} value={`segment:${s.id}`}>
                      {s.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            <Button type="button" variant="outline" disabled={!source || pending} onClick={invite}>
              Invita
            </Button>
          </div>
        </div>
      )}
      {canChooseList && (
        <div className="space-y-2">
          <label htmlFor={`${id}-join`} className="text-sm font-medium">
            Chi si iscrive o partecipa entra nella lista
          </label>
          <select
            id={`${id}-join`}
            className={SELECT}
            value={join}
            disabled={pending}
            aria-describedby={`${id}-join-help`}
            onChange={e => {
              const next = e.target.value
              setJoin(next)
              setMessage(null)
              startTransition(async () => {
                const r = await setEventList(eventId, next || null)
                if (!r.ok) {
                  setJoin(joinListId ?? '')
                  setMessage({ text: r.error, error: true })
                } else router.refresh()
              })
            }}
          >
            <option value="">Nessuna lista</option>
            {lists.map(l => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <p id={`${id}-join-help`} className="text-xs text-muted-foreground">
            Entra solo chi ha dato il consenso alle email promozionali e non era uscito da quella lista.
          </p>
        </div>
      )}
      {message && (
        <p role={message.error ? 'alert' : 'status'} className={message.error ? 'text-sm text-destructive' : 'text-sm'}>
          {message.text}
        </p>
      )}
    </div>
  )
}
