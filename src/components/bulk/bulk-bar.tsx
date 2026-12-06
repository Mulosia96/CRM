'use client'

import { STAGE_LABEL, STAGES } from '@/features/stages/stages'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { bulkTag, bulkUpdateField, softDelete } from '@/features/bulk-ops/actions'
import type { BulkField } from '@/features/bulk-ops/service'
import { subscribeToList } from '@/features/mailing-lists/actions'
import { addToStaticSegment } from '@/features/segments/actions'
import type { CustomFieldDef } from '@/features/custom-fields/validate'
import type { Tag } from '@/features/tags/service'
import type { Notice } from './undo-notice'
import { FillButton } from '@/components/ai/fill-dialog'
import { EnrollByHand } from '@/components/automations/enroll-by-hand'

type Props = {
  entityType: 'contact' | 'company'
  selected: string[]
  tags: Tag[]
  customDefs: CustomFieldDef[]
  staticSegments: { id: string; name: string }[]
  isOwner: boolean
  /** Mailing lists the role may subscribe people to (contacts only); none = no list action. */
  mailingLists?: { id: string; name: string }[]
  onDone: (notice: Notice) => void
  /** The assistant can complete and tidy the chosen contacts (plan tappa 9, Task 6). */
  ai?: boolean
  /** Automations switched on that start by hand (plan tappa 11, Task 4). */
  manualAutomations?: { id: string; name: string }[]
}

/** Appears when rows are selected: add a tag, change one field, delete. */
export function BulkBar({ entityType, selected, tags, customDefs, staticSegments, isOwner, mailingLists = [], onDone, ai = false, manualAutomations = [] }: Props) {
  const [mode, setMode] = useState<'none' | 'tag' | 'field' | 'segment' | 'list' | 'automation'>('none')
  const [listId, setListId] = useState('')
  const [segmentId, setSegmentId] = useState('')
  const [tagId, setTagId] = useState('')
  const [field, setField] = useState<BulkField>('address.city')
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  if (selected.length === 0) return null
  const n = selected.length
  const canDelete = n === 1 || isOwner

  function run(fn: () => Promise<{ ok: true; data: { operationId: string } } | { ok: false; error: string }>, message: string) {
    setError(null)
    startTransition(async () => {
      const r = await fn()
      if (!r.ok) return setError(r.error)
      setMode('none')
      setValue('')
      onDone({ message, operationId: r.data.operationId })
    })
  }

  const fields: { value: BulkField; label: string }[] = [
    { value: 'address.city', label: 'Città' },
    { value: 'address.province', label: 'Provincia' },
    { value: 'stage', label: 'Fase' },
    ...customDefs.map(d => ({ value: `custom.${d.key}` as BulkField, label: d.label })),
  ]

  return (
    <div className="space-y-2 rounded-xl border bg-card p-3 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="px-1 text-sm font-medium">{n === 1 ? '1 selezionato' : `${n} selezionati`}</span>
        <Button size="sm" variant={mode === 'tag' ? 'secondary' : 'outline'} onClick={() => setMode(mode === 'tag' ? 'none' : 'tag')}>
          Aggiungi etichetta
        </Button>
        <Button size="sm" variant={mode === 'field' ? 'secondary' : 'outline'} onClick={() => setMode(mode === 'field' ? 'none' : 'field')}>
          Modifica un campo
        </Button>
        <Button size="sm" variant={mode === 'segment' ? 'secondary' : 'outline'} onClick={() => setMode(mode === 'segment' ? 'none' : 'segment')}>
          Aggiungi a un segmento fisso
        </Button>
        {entityType === 'contact' && mailingLists.length > 0 && (
          <Button size="sm" variant={mode === 'list' ? 'secondary' : 'outline'} onClick={() => setMode(mode === 'list' ? 'none' : 'list')}>
            Iscrivi a una lista
          </Button>
        )}
        {entityType === 'contact' && manualAutomations.length > 0 && (
          <Button size="sm" variant={mode === 'automation' ? 'secondary' : 'outline'} onClick={() => setMode(mode === 'automation' ? 'none' : 'automation')}>
            Metti in automazione
          </Button>
        )}
        {ai && entityType === 'contact' && selected.length <= 200 && <FillButton selected={selected} onDone={onDone} />}
        <Button
          size="sm"
          variant="destructive"
          disabled={!canDelete || pending}
          title={canDelete ? undefined : 'Il tuo ruolo non può eliminare più righe insieme'}
          onClick={() => {
            if (confirm(`Spostare ${n === 1 ? 'questa riga' : `queste ${n} righe`} nel cestino? Potrai recuperarle per 30 giorni.`)) {
              run(() => softDelete(entityType, selected), n === 1 ? 'Spostato nel cestino.' : `${n} righe spostate nel cestino.`)
            }
          }}
        >
          Elimina
        </Button>
      </div>
      {mode === 'automation' && <EnrollByHand automations={manualAutomations} target={{ contactIds: selected }} label="Metti" />}
      {mode === 'tag' && (
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Etichetta"
            className="h-9 rounded-lg border border-input bg-card px-2 text-sm"
            value={tagId}
            onChange={e => setTagId(e.target.value)}
          >
            <option value="">Scegli un’etichetta</option>
            {tags.map(t => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            disabled={!tagId || pending}
            onClick={() =>
              run(
                async () => {
                  const r = await bulkTag(entityType, selected, tagId)
                  return r
                },
                `Etichetta aggiunta a ${n === 1 ? '1 riga' : `${n} righe`}.`,
              )
            }
          >
            Applica
          </Button>
          {tags.length === 0 && <span className="text-sm text-muted-foreground">Crea prima un’etichetta dalle impostazioni.</span>}
        </div>
      )}
      {mode === 'field' && (
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Campo"
            className="h-9 rounded-lg border border-input bg-card px-2 text-sm"
            value={field}
            onChange={e => setField(e.target.value as BulkField)}
          >
            {fields.map(f => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
          {field === 'stage' ? (
            <select aria-label="Nuova fase" className="h-9 rounded-lg border border-input bg-card px-2 text-sm" value={value} onChange={e => setValue(e.target.value)}>
              <option value="">Scegli una fase</option>
              {STAGES.map(s => (
                <option key={s} value={s}>
                  {STAGE_LABEL[s]}
                </option>
              ))}
            </select>
          ) : (
            <Input aria-label="Nuovo valore" className="h-8 max-w-56" placeholder="Nuovo valore" value={value} onChange={e => setValue(e.target.value)} />
          )}
          <Button
            size="sm"
            disabled={pending}
            onClick={() => run(() => bulkUpdateField(entityType, selected, field, value), `${n === 1 ? '1 riga modificata' : `${n} righe modificate`}.`)}
          >
            Applica
          </Button>
        </div>
      )}
      {mode === 'segment' && (
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Segmento fisso"
            className="h-9 rounded-lg border border-input bg-card px-2 text-sm"
            value={segmentId}
            onChange={e => setSegmentId(e.target.value)}
          >
            <option value="">Scegli un segmento fisso</option>
            {staticSegments.map(s => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            disabled={!segmentId || pending}
            onClick={() => {
              setError(null)
              startTransition(async () => {
                const r = await addToStaticSegment(segmentId, selected)
                if (!r.ok) return setError(r.error)
                setMode('none')
                onDone({ message: `${r.data.added} aggiunti al segmento.` })
              })
            }}
          >
            Aggiungi
          </Button>
          {staticSegments.length === 0 && <span className="text-sm text-muted-foreground">Crea prima un segmento fisso nella pagina Segmenti.</span>}
        </div>
      )}
      {mode === 'list' && (
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Lista"
            className="h-9 rounded-lg border border-input bg-card px-2 text-sm"
            value={listId}
            onChange={e => setListId(e.target.value)}
          >
            <option value="">Scegli una lista</option>
            {mailingLists.map(l => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            disabled={!listId || pending}
            onClick={() => {
              setError(null)
              startTransition(async () => {
                const r = await subscribeToList(listId, selected)
                if (!r.ok) return setError(r.error)
                setMode('none')
                onDone({ message: subscribeMessage(r.data) })
              })
            }}
          >
            Iscrivi
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

/** "2 persone iscritte. 1 saltata: senza consenso." */
function subscribeMessage(r: { added: number; skippedNoConsent: number; skippedUnsubscribed: number; already: number }): string {
  const parts = [r.added === 1 ? '1 persona iscritta' : `${r.added} persone iscritte`]
  if (r.already) parts.push(`${r.already} già nella lista`)
  if (r.skippedNoConsent) parts.push(`${r.skippedNoConsent} ${r.skippedNoConsent === 1 ? 'saltata' : 'saltate'}: senza consenso alle email`)
  if (r.skippedUnsubscribed)
    parts.push(
      `${r.skippedUnsubscribed} ${r.skippedUnsubscribed === 1 ? 'saltata' : 'saltate'}: si ${r.skippedUnsubscribed === 1 ? 'era disiscritta' : 'erano disiscritte'}`,
    )
  return parts.join('. ') + '.'
}
