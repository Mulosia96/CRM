'use client'

import { useState, useTransition } from 'react'
import { Panel } from '@/components/layout/panel'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { adminReplyTicket } from '@/features/support/actions'

export function ReplyForm({ id }: { id: string }) {
  const [body, setBody] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()
  const send = (close: boolean) =>
    start(async () => {
      setMsg(null)
      const r = await adminReplyTicket(id, body, close)
      if (r.ok) {
        setBody('')
        setMsg({ ok: true, text: close ? 'Risposta mandata, segnalazione chiusa' : 'Risposta mandata' })
      } else setMsg({ ok: false, text: r.error })
    })
  return (
    <Panel title="Rispondi">
      <Label htmlFor="reply" className="sr-only">
        Risposta
      </Label>
      <Textarea id="reply" rows={5} value={body} onChange={e => setBody(e.target.value)} />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button disabled={pending} onClick={() => send(false)}>
          Rispondi
        </Button>
        <Button variant="outline" disabled={pending} onClick={() => send(true)}>
          Rispondi e chiudi
        </Button>
      </div>
      {msg && (
        <p role={msg.ok ? 'status' : 'alert'} className={`mt-2 text-sm ${msg.ok ? '' : 'text-destructive'}`}>
          {msg.text}
        </p>
      )}
    </Panel>
  )
}
