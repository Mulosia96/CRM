'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { saveAiSettings } from '@/features/ai/actions'

export function AiSettingsForm({ initial, examples, max }: { initial: { enabled: boolean; tone: string }; examples: string[]; max: number }) {
  const [enabled, setEnabled] = useState(initial.enabled)
  const [tone, setTone] = useState(initial.tone)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()
  return (
    <form
      className="space-y-4 rounded-xl border bg-card p-4"
      onSubmit={e => {
        e.preventDefault()
        setMsg(null)
        start(async () => {
          const r = await saveAiSettings({ enabled, tone })
          setMsg(r.ok ? { ok: true, text: 'Impostazioni salvate' } : { ok: false, text: r.error })
        })
      }}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p id="ai-enabled-label" className="text-sm font-medium">
            Assistente acceso
          </p>
          <p id="ai-enabled-hint" className="text-sm text-muted-foreground">
            Se lo spegni, nessuno dell’attività lo vede e nessun dato parte verso il servizio IA. La chat di aiuto resta.
          </p>
        </div>
        <Switch
          // Base UI moves the id to its hidden input, so the name goes on the switch itself.
          aria-labelledby="ai-enabled-label"
          checked={enabled} onCheckedChange={v => setEnabled(v)} aria-describedby="ai-enabled-hint" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ai-tone">Il tono della tua attività</Label>
        <p id="ai-tone-hint" className="text-sm text-muted-foreground">
          Come parli ai tuoi clienti: l’assistente lo usa in ogni bozza. Due o tre frasi bastano.
        </p>
        <Textarea id="ai-tone" value={tone} maxLength={max} rows={4} onChange={e => setTone(e.target.value)} aria-describedby="ai-tone-hint" />
        <div className="flex flex-wrap gap-2 pt-1">
          {examples.map((x, i) => (
            <Button key={i} type="button" variant="outline" size="sm" onClick={() => setTone(x)}>
              Esempio {i + 1}
            </Button>
          ))}
        </div>
      </div>
      {msg && (
        <p role={msg.ok ? 'status' : 'alert'} className={`text-sm ${msg.ok ? '' : 'text-destructive'}`}>
          {msg.text}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        Salva
      </Button>
    </form>
  )
}
