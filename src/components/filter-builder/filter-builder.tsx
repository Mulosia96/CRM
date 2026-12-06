'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Filter, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { saveSegment } from '@/features/segments/actions'
import { isGroup, OP_LABEL, type FieldSpec, type FilterCondition, type FilterGroup, type FilterOp, type ObjectType } from '@/features/segments/types'

export type Choice = { id: string; name: string }

type Props = {
  objectType: ObjectType
  catalog: FieldSpec[]
  tags: Choice[]
  segments: Choice[]
  companies: Choice[]
  products?: Choice[]
  initial: FilterGroup | null
  error?: string
}

const NO_VALUE: FilterOp[] = ['is_empty', 'is_not_empty']

const CONSENT_LABEL: Record<string, string> = { granted: 'dato', revoked: 'revocato', unknown: 'non indicato' }

function emptyCondition(catalog: FieldSpec[]): FilterCondition {
  const first = catalog[0]
  return { field: first.field, op: first.ops[0], value: '' }
}

/** Filter editor above a list: conditions and groups (up to 3 levels), applied through the URL. */
export function FilterBuilder({ objectType, catalog, tags, segments, companies, products = [], initial, error }: Props) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [open, setOpen] = useState(!!initial && initial.conditions.length > 0)
  const [group, setGroup] = useState<FilterGroup>(initial ?? { match: 'all', conditions: [] })
  const [segmentName, setSegmentName] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function apply(next: FilterGroup | null) {
    const p = new URLSearchParams(params)
    if (next && next.conditions.length > 0) p.set('filtro', JSON.stringify(next))
    else p.delete('filtro')
    p.delete('pagina')
    router.replace(`${pathname}?${p.toString()}`)
  }

  const active = (initial?.conditions.length ?? 0) > 0

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={active ? 'secondary' : 'outline'} onClick={() => setOpen(!open)}>
          <Filter aria-hidden />
          Filtri{active ? ` (${initial!.conditions.length})` : ''}
        </Button>
        {active && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setGroup({ match: 'all', conditions: [] })
              apply(null)
            }}
          >
            Togli i filtri
          </Button>
        )}
      </div>
      {open && (
        <div className="space-y-3 rounded-xl border bg-card p-3">
          <GroupEditor group={group} depth={1} catalog={catalog} choices={{ tags, segments, companies, products }} onChange={setGroup} />
          <div className="flex flex-wrap items-center gap-2 border-t pt-3">
            <Button size="sm" onClick={() => apply(group)}>
              Applica
            </Button>
            <Input
              aria-label="Nome del segmento"
              className="h-8 max-w-56"
              placeholder="Nome del segmento"
              value={segmentName}
              onChange={e => setSegmentName(e.target.value)}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={pending || group.conditions.length === 0}
              onClick={() =>
                startTransition(async () => {
                  const r = await saveSegment({ name: segmentName || 'Nuovo segmento', objectType, kind: 'dynamic', definition: group })
                  setMessage(r.ok ? 'Segmento salvato: lo trovi in Segmenti.' : r.error)
                  if (r.ok) setSegmentName('')
                })
              }
            >
              Salva come segmento
            </Button>
          </div>
          {message && (
            <p role="status" className="text-sm">
              {message}
            </p>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          Il filtro non è valido: {error}
        </p>
      )}
    </div>
  )
}

export type Choices = { tags: Choice[]; segments: Choice[]; companies: Choice[]; products?: Choice[] }

export function GroupEditor({
  group,
  depth,
  catalog,
  choices,
  onChange,
}: {
  group: FilterGroup
  depth: number
  catalog: FieldSpec[]
  choices: Choices
  onChange: (g: FilterGroup) => void
}) {
  const set = (i: number, c: FilterCondition | FilterGroup) => onChange({ ...group, conditions: group.conditions.map((x, j) => (j === i ? c : x)) })
  const remove = (i: number) => onChange({ ...group, conditions: group.conditions.filter((_, j) => j !== i) })
  return (
    <div className={depth > 1 ? 'space-y-2 rounded-lg border border-dashed p-2' : 'space-y-2'}>
      <div className="flex items-center gap-2 text-sm">
        <span>Mostra chi soddisfa</span>
        <select
          aria-label="Tipo di gruppo"
          className="h-9 rounded-lg border border-input bg-card px-2"
          value={group.match}
          onChange={e => onChange({ ...group, match: e.target.value as 'all' | 'any' })}
        >
          <option value="all">tutte le condizioni</option>
          <option value="any">almeno una condizione</option>
        </select>
      </div>
      {group.conditions.map((c, i) => (
        <div key={i} className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            {isGroup(c) ? (
              <GroupEditor group={c} depth={depth + 1} catalog={catalog} choices={choices} onChange={g => set(i, g)} />
            ) : (
              <ConditionEditor condition={c} catalog={catalog} choices={choices} onChange={x => set(i, x)} />
            )}
          </div>
          <Button size="icon" variant="ghost" aria-label="Togli condizione" onClick={() => remove(i)}>
            <X aria-hidden />
          </Button>
        </div>
      ))}
      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={() => onChange({ ...group, conditions: [...group.conditions, emptyCondition(catalog)] })}>
          <Plus aria-hidden />
          Condizione
        </Button>
        {depth < 3 && (
          <Button size="sm" variant="ghost" onClick={() => onChange({ ...group, conditions: [...group.conditions, { match: 'any', conditions: [emptyCondition(catalog)] }] })}>
            <Plus aria-hidden />
            Gruppo
          </Button>
        )}
      </div>
    </div>
  )
}

function ConditionEditor({
  condition,
  catalog,
  choices,
  onChange,
}: {
  condition: FilterCondition
  catalog: FieldSpec[]
  choices: Choices
  onChange: (c: FilterCondition) => void
}) {
  const spec = catalog.find(s => s.field === condition.field) ?? catalog[0]
  const selectClass = 'h-9 rounded-lg border border-input bg-card px-2 text-sm'
  const listFor = spec.type === 'tags' ? choices.tags : spec.type === 'segment' ? choices.segments : spec.type === 'company' ? choices.companies : spec.type === 'product' ? (choices.products ?? []) : null

  let valueInput: React.ReactNode = null
  if (!NO_VALUE.includes(condition.op)) {
    if (listFor) {
      valueInput = (
        <select aria-label="Valore" className={selectClass} value={String(condition.value ?? '')} onChange={e => onChange({ ...condition, value: e.target.value })}>
          <option value="">Scegli…</option>
          {listFor.map(o => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      )
    } else if (spec.type === 'boolean') {
      valueInput = (
        <select aria-label="Valore" className={selectClass} value={condition.value === false ? 'no' : 'sì'} onChange={e => onChange({ ...condition, value: e.target.value === 'sì' })}>
          <option value="sì">sì</option>
          <option value="no">no</option>
        </select>
      )
    } else if (spec.type === 'consent') {
      valueInput = (
        <select aria-label="Valore" className={selectClass} value={String(condition.value ?? '')} onChange={e => onChange({ ...condition, value: e.target.value })}>
          <option value="">Scegli…</option>
          {(spec.options ?? []).map(o => (
            <option key={o} value={o}>
              {CONSENT_LABEL[o] ?? o}
            </option>
          ))}
        </select>
      )
    } else if (spec.type === 'select' && condition.op !== 'in') {
      valueInput = (
        <select aria-label="Valore" className={selectClass} value={String(condition.value ?? '')} onChange={e => onChange({ ...condition, value: e.target.value })}>
          <option value="">Scegli…</option>
          {(spec.options ?? []).map(o => (
            <option key={o} value={o}>
              {spec.optionLabels?.[o] ?? o}
            </option>
          ))}
        </select>
      )
    } else if (condition.op === 'between') {
      const [a, b] = Array.isArray(condition.value) ? (condition.value as string[]) : ['', '']
      const ph = spec.type === 'date' ? 'gg/mm/aaaa' : undefined
      valueInput = (
        <span className="flex items-center gap-1">
          <Input aria-label="Da" className="h-8 w-32" placeholder={ph} value={a ?? ''} onChange={e => onChange({ ...condition, value: [e.target.value, b] })} />
          <span className="text-sm">e</span>
          <Input aria-label="A" className="h-8 w-32" placeholder={ph} value={b ?? ''} onChange={e => onChange({ ...condition, value: [a, e.target.value] })} />
        </span>
      )
    } else if (condition.op === 'in') {
      valueInput = (
        <Input
          aria-label="Valori separati da virgola"
          className="h-8 w-56"
          placeholder="Valori separati da virgola"
          value={Array.isArray(condition.value) ? (condition.value as string[]).join(', ') : ''}
          onChange={e => onChange({ ...condition, value: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })}
        />
      )
    } else {
      valueInput = (
        <Input
          aria-label="Valore"
          className="h-8 w-44"
          placeholder={spec.type === 'date' ? 'gg/mm/aaaa' : undefined}
          value={String(condition.value ?? '')}
          onChange={e => onChange({ ...condition, value: e.target.value })}
        />
      )
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label="Campo"
        className={selectClass}
        value={spec.field}
        onChange={e => {
          const next = catalog.find(s => s.field === e.target.value)!
          onChange({ field: next.field, op: next.ops[0], value: next.type === 'boolean' ? true : '' })
        }}
      >
        {catalog.map(s => (
          <option key={s.field} value={s.field}>
            {s.label}
          </option>
        ))}
      </select>
      <select aria-label="Condizione" className={selectClass} value={condition.op} onChange={e => onChange({ ...condition, op: e.target.value as FilterOp, value: '' })}>
        {spec.ops.map(op => (
          <option key={op} value={op}>
            {OP_LABEL[op]}
          </option>
        ))}
      </select>
      {valueInput}
    </div>
  )
}
