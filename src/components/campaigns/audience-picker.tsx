'use client'

import type { Audience } from '@/db/schema'

type Option = { id: string; name: string; detail?: string }

function Choices({
  legend,
  options,
  picked,
  onToggle,
  empty,
}: {
  legend: string
  options: Option[]
  picked: string[]
  onToggle: (id: string, on: boolean) => void
  empty: string
}) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      {options.length === 0 && <p className="text-sm text-muted-foreground">{empty}</p>}
      {options.map(o => (
        <label key={o.id} className="flex items-center gap-2 rounded-lg border p-2 text-sm">
          <input type="checkbox" className="size-4 accent-primary" checked={picked.includes(o.id)} onChange={e => onToggle(o.id, e.target.checked)} />
          <span className="flex-1">{o.name}</span>
          {o.detail && <span className="text-muted-foreground">{o.detail}</span>}
        </label>
      ))}
    </fieldset>
  )
}

/** Who receives a campaign (design 2026-11-02 §5.3): lists and/or segments, minus exclusions. Each person once. */
export function AudiencePicker({
  value,
  onChange,
  lists,
  segments,
  disabled,
}: {
  value: Audience
  onChange: (a: Audience) => void
  lists: Option[]
  segments: Option[]
  disabled?: boolean
}) {
  const toggle = (key: 'lists' | 'segments' | 'excludeLists' | 'excludeSegments') => (id: string, on: boolean) =>
    onChange({ ...value, [key]: on ? [...value[key].filter(x => x !== id), id] : value[key].filter(x => x !== id) })
  const excluding = value.excludeLists.length + value.excludeSegments.length > 0
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-4 rounded-xl border bg-card p-4">
      <div role="group" aria-label="Chi la riceve" className="grid gap-4 md:grid-cols-2">
        <Choices legend="Mailing list" options={lists} picked={value.lists} onToggle={toggle('lists')} empty="Ancora nessuna mailing list." />
        <Choices
          legend="Segmenti di persone"
          options={segments}
          picked={value.segments}
          onToggle={toggle('segments')}
          empty="Ancora nessun segmento di persone."
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Dalle liste entra chi è iscritto e ha il consenso; dai segmenti chi ha il consenso alle email promozionali. Chi è in più gruppi la riceve una volta.
      </p>
      <details open={excluding} className="rounded-lg border p-3">
        <summary className="cursor-pointer text-sm font-medium">Escludi qualcuno</summary>
        <div role="group" aria-label="Chi non la riceve" className="mt-3 grid gap-4 md:grid-cols-2">
          <Choices legend="Escludi le liste" options={lists} picked={value.excludeLists} onToggle={toggle('excludeLists')} empty="—" />
          <Choices legend="Escludi i segmenti" options={segments} picked={value.excludeSegments} onToggle={toggle('excludeSegments')} empty="—" />
        </div>
      </details>
    </fieldset>
  )
}
