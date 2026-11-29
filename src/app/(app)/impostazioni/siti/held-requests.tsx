'use client'

import { useState, useTransition } from 'react'
import { Panel } from '@/components/layout/panel'
import { Button } from '@/components/ui/button'
import { discardHeld, importHeld } from '@/features/billing/actions'

type Row = { id: string; summary: string; when: string; reason: 'read_only' | 'limit' }

/** What the sites sent while the CRM was read-only or full (plan tappa 8, Task 6): kept 30 days. */
export function HeldRequests({ rows, total, readOnly }: { rows: Row[]; total: number; readOnly: boolean }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()
  return (
    <Panel
      title={`Dati messi da parte (${total.toLocaleString('it-IT')})`}
      actions={
        !readOnly && (
          <Button
            size="sm"
            disabled={pending}
            onClick={() =>
              start(async () => {
                setMsg(null)
                const r = await importHeld()
                if (!r.ok) return setMsg({ ok: false, text: r.error })
                const { imported, refused, left } = r.data
                setMsg({
                  ok: true,
                  text: `Importati ${imported}${refused ? `, ${refused} non validi scartati` : ''}${left ? `; ne restano ${left}: non c’è ancora posto nel piano` : ''}.`,
                })
              })
            }
          >
            Importa ora
          </Button>
        )
      }
    >
      <p className="mb-3 text-sm text-muted-foreground">
        I siti e i moduli hanno mandato questi dati quando il CRM era in sola lettura o al limite del piano. Restano qui 30 giorni.
        {readOnly && ' Scegli un piano per importarli.'}
      </p>
      <ul className="divide-y text-sm">
        {rows.map(r => (
          <li key={r.id} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0">
              <span className="block truncate">{r.summary}</span>
              <span className="block text-muted-foreground">
                {r.when} · {r.reason === 'limit' ? 'limite del piano' : 'sola lettura'}
              </span>
            </span>
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => start(async () => void (await discardHeld(r.id)))}
              aria-label={`Scarta ${r.summary}`}
            >
              Scarta
            </Button>
          </li>
        ))}
      </ul>
      {msg && (
        <p role={msg.ok ? 'status' : 'alert'} className={`mt-2 text-sm ${msg.ok ? '' : 'text-destructive'}`}>
          {msg.text}
        </p>
      )}
    </Panel>
  )
}
