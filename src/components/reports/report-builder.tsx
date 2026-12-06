'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState, useTransition } from 'react'
import { GroupEditor, type Choice } from '@/components/filter-builder/filter-builder'
import { Panel } from '@/components/layout/panel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { deleteReport, exportReportAction, runReportAction, saveReport } from '@/features/reports/actions'
import { addTile } from '@/features/reports/dashboard-actions'
import type { SourceSpec } from '@/features/reports/catalog'
import type { ReportResult } from '@/features/reports/run'
import {
  CHART_LABEL,
  defaultSpec,
  CHART_TYPES,
  GRAIN_LABEL,
  PERIOD_LABEL,
  periodText,
  PERIOD_PRESETS,
  suggestChart,
  TIME_GRAINS,
  validateSpec,
  type ChartType,
  type PeriodPreset,
  type ReportSpec,
  type Split,
  type TimeGrain,
} from '@/features/reports/spec'
import type { FieldSpec, FilterGroup } from '@/features/segments/types'
import { PeopleDialog } from './people-dialog'
import { ReportChart } from './report-chart'

const selectClass = 'h-9 w-full rounded-lg border border-input bg-card px-2 text-sm'

export type BuilderProps = {
  catalog: SourceSpec[]
  filterCatalog: { contact: FieldSpec[]; company: FieldSpec[] }
  choices: { tags: Choice[]; companies: Choice[]; segments: (Choice & { objectType: 'contact' | 'company' })[]; lists: Choice[] }
  roles: { id: string; name: string; owner: boolean }[]
  initial: { id: string | null; name: string; description: string | null; spec: ReportSpec; visibleTo: string[] }
  canEdit: boolean
  canDelete: boolean
  canMakeSegment: boolean
  canExport: boolean
  /** A new report made from "Aggiungi un riquadro": once saved it lands on this dashboard. */
  addTo?: string
}

const measureValue = (m: ReportSpec['measure']) => ('ready' in m ? `ready:${m.ready}` : m.op === 'count' ? 'count' : `${m.op}:${m.field}`)
function measureFrom(v: string): ReportSpec['measure'] {
  if (v === 'count') return { op: 'count' }
  const [a, b] = v.split(':')
  return a === 'ready' ? { ready: b } : { op: a as 'sum' | 'avg' | 'min' | 'max', field: b }
}

const parseBands = (s: string) =>
  s
    .split(/[;\s]+|,(?=\s)/)
    .map(x => x.trim().replace(/€/g, '').replace(/\./g, '').replace(',', '.'))
    .filter(Boolean)
    .map(Number)

/** The report builder (design §7.1): a column of choices and a preview that updates while choosing. */
export function ReportBuilder(props: BuilderProps) {
  const { catalog, filterCatalog, choices, roles, initial, canEdit, canDelete, canMakeSegment, canExport, addTo } = props
  const router = useRouter()
  const [spec, setSpec] = useState<ReportSpec>(initial.spec)
  const [name, setName] = useState(initial.name)
  const [description, setDescription] = useState(initial.description ?? '')
  const [visibleTo, setVisibleTo] = useState<string[]>(initial.visibleTo)
  const [result, setResult] = useState<ReportResult | null>(null)
  const [runError, setRunError] = useState<string | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [picked, setPicked] = useState<{ keys: (string | null)[]; label: string } | null>(null)
  const [bandsText, setBandsText] = useState<Record<number, string>>(() =>
    Object.fromEntries(initial.spec.split.map((s, i) => [i, (s.bands ?? []).map(b => b.toLocaleString('it-IT')).join('; ')])),
  )
  const [pending, startTransition] = useTransition()

  const source = catalog.find(s => s.key === spec.source) ?? catalog[0]
  const check = useMemo(() => validateSpec(spec, { catalog }), [spec, catalog])
  // Only the query depends on the data choices: changing the chart reuses the result.
  const queryKey = JSON.stringify({ ...spec, chart: undefined })

  useEffect(() => {
    if (!check.ok) return
    let live = true
    const t = setTimeout(() => {
      runReportAction({ ...spec, chart: { type: spec.split.length === 0 ? 'number' : 'table' } }).then(r => {
        if (!live) return
        if (r.ok) {
          setResult(r.data)
          setRunError(null)
        } else setRunError(r.error)
      })
    }, 300)
    return () => {
      live = false
      clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey])

  const set = (patch: Partial<ReportSpec>) => {
    setMessage(null)
    setSpec(s => {
      const next = { ...s, ...patch }
      // "Solo i primi" needs one division that is not a date.
      if (next.top !== undefined && (next.split.length !== 1 || next.split[0].grain)) next.top = undefined
      // A chart that no longer fits the divisions becomes the suggested one.
      if (!validateSpec(next, { catalog }).ok && patch.chart === undefined) next.chart = { type: suggestChart(next, source) }
      return next
    })
  }
  const setSplit = (i: number, s: Split | null) => {
    const split = [...spec.split]
    if (s === null) split.splice(i, 1)
    else split[i] = s
    set({ split, chart: { type: suggestChart({ split }, source) } })
  }

  const numeric = source.fields.filter(f => (f.type === 'number' || f.type === 'money') && !f.splitOnly)
  const entitySegments = choices.segments.filter(s => s.objectType === source.entity)
  const filterKind = !spec.filter ? 'none' : 'group' in spec.filter ? 'group' : 'segmentId' in spec.filter ? 'segment' : 'list'
  const chartTypes = CHART_TYPES.filter(t => validateSpec({ ...spec, chart: { type: t } }, { catalog }).ok)

  function save(asNew: boolean) {
    startTransition(async () => {
      const r = await saveReport(asNew ? null : initial.id, { name: asNew && initial.id ? `${name} (copia)` : name, description, spec, visibleTo })
      if (!r.ok) return setMessage({ ok: false, text: r.error })
      if (addTo && !initial.id) {
        const t = await addTile(addTo, r.data.id)
        if (!t.ok) return setMessage({ ok: false, text: `Report salvato, ma non aggiunto alla dashboard: ${t.error}` })
        return router.push(`/report/dashboard/${addTo}`)
      }
      setMessage({ ok: true, text: 'Report salvato.' })
      if (asNew || !initial.id) router.push(`/report/${r.data.id}`)
      else router.refresh()
    })
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
      <div className="space-y-4">
        <Panel title="1. Cosa vuoi analizzare?">
          <div className="grid gap-2" role="radiogroup" aria-label="Cosa vuoi analizzare">
            {catalog.map(s => (
              <label
                key={s.key}
                className={`flex cursor-pointer gap-2 rounded-lg border p-2 text-sm ${s.key === spec.source ? 'border-primary bg-secondary' : ''}`}
              >
                <input type="radio" name="report-source" className="mt-1" checked={s.key === spec.source} onChange={() => setSpec(defaultSpec(s))} />
                <span>
                  <span className="font-medium">{s.label}</span>
                  <span className="block text-muted-foreground">{s.example}</span>
                </span>
              </label>
            ))}
          </div>
        </Panel>

        <Panel title="2. Cosa vuoi misurare?">
          <Label htmlFor="report-measure" className="sr-only">
            Misura
          </Label>
          <select id="report-measure" className={selectClass} value={measureValue(spec.measure)} onChange={e => set({ measure: measureFrom(e.target.value) })}>
            <option value="count">Quante: {source.countLabel.toLowerCase()}</option>
            {source.ready.map(r => (
              <option key={r.key} value={`ready:${r.key}`}>
                {r.label}
              </option>
            ))}
            {numeric.map(f => (
              <optgroup key={f.key} label={f.label}>
                <option value={`sum:${f.key}`}>{f.label}: somma</option>
                <option value={`avg:${f.key}`}>{f.label}: media</option>
                <option value={`min:${f.key}`}>{f.label}: minimo</option>
                <option value={`max:${f.key}`}>{f.label}: massimo</option>
              </optgroup>
            ))}
          </select>
        </Panel>

        <Panel title="3. Dividi per">
          <div className="space-y-3">
            {[0, 1].map(i => {
              const s = spec.split[i]
              if (i > spec.split.length) return null
              const field = s ? source.fields.find(f => f.key === s.field) : undefined
              return (
                <div key={i} className="space-y-2">
                  <Label htmlFor={`report-split-${i}`}>{i === 0 ? 'Prima divisione' : 'Poi per (facoltativo)'}</Label>
                  <select
                    id={`report-split-${i}`}
                    className={selectClass}
                    value={s?.field ?? ''}
                    onChange={e => {
                      const f = source.fields.find(x => x.key === e.target.value)
                      if (!f) return setSplit(i, null)
                      setBandsText(b => ({ ...b, [i]: '' }))
                      setSplit(
                        i,
                        f.type === 'date'
                          ? { field: f.key, grain: 'month' }
                          : f.type === 'number' || f.type === 'money'
                            ? { field: f.key, bands: [100] }
                            : { field: f.key },
                      )
                    }}
                  >
                    <option value="">{i === 0 ? 'Non dividere' : 'Nessuna'}</option>
                    {source.fields
                      .filter(f => !spec.split.some((x, j) => j !== i && x.field === f.key))
                      .map(f => (
                        <option key={f.key} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                  </select>
                  {s && field?.type === 'date' && (
                    <select
                      aria-label="Ogni"
                      className={selectClass}
                      value={s.grain}
                      onChange={e => setSplit(i, { field: s.field, grain: e.target.value as TimeGrain })}
                    >
                      {TIME_GRAINS.map(g => (
                        <option key={g} value={g}>
                          {GRAIN_LABEL[g]}
                        </option>
                      ))}
                    </select>
                  )}
                  {s && (field?.type === 'number' || field?.type === 'money') && (
                    <div className="space-y-1">
                      <Label htmlFor={`report-bands-${i}`} className="text-xs text-muted-foreground">
                        Fasce: scrivi i limiti{field.type === 'money' ? ' in euro' : ''}, separati da punto e virgola
                      </Label>
                      <Input
                        id={`report-bands-${i}`}
                        placeholder={field.type === 'money' ? '10.000; 50.000' : '5; 10'}
                        value={bandsText[i] ?? ''}
                        onChange={e => {
                          setBandsText(b => ({ ...b, [i]: e.target.value }))
                          const bands = parseBands(e.target.value)
                          if (bands.length && bands.every(Number.isFinite)) setSplit(i, { field: s.field, bands })
                        }}
                      />
                    </div>
                  )}
                </div>
              )
            })}
            {spec.split.length === 1 && !spec.split[0].grain && (
              <div className="space-y-2">
                <Label htmlFor="report-top">Quanti gruppi</Label>
                <select
                  id="report-top"
                  className={selectClass}
                  value={spec.top ?? ''}
                  onChange={e => set({ top: e.target.value ? Number(e.target.value) : undefined })}
                >
                  <option value="">Tutti</option>
                  {[5, 10, 20].map(n => (
                    <option key={n} value={n}>
                      Solo i primi {n}, dal più grande
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </Panel>

        <Panel title="4. Filtra">
          <div className="space-y-2">
            {spec.only && (
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <span>
                  Solo {source.fields.find(f => f.key === spec.only!.field)?.label.toLowerCase() ?? spec.only.field}: <strong>{spec.only.values.join(', ')}</strong>
                </span>
                <Button type="button" variant="ghost" size="sm" onClick={() => set({ only: undefined })}>
                  Togli
                </Button>
              </p>
            )}
            <select
              aria-label="Tipo di filtro"
              className={selectClass}
              value={filterKind}
              onChange={e => {
                const v = e.target.value
                set({
                  filter:
                    v === 'group'
                      ? { group: { match: 'all', conditions: [] } }
                      : v === 'segment' && entitySegments[0]
                        ? { segmentId: entitySegments[0].id }
                        : v === 'list' && choices.lists[0]
                          ? { listId: choices.lists[0].id }
                          : undefined,
                })
              }}
            >
              <option value="none">Tutti</option>
              <option value="group">Solo chi soddisfa delle condizioni</option>
              {entitySegments.length > 0 && <option value="segment">Solo un segmento</option>}
              {source.entity === 'contact' && choices.lists.length > 0 && <option value="list">Solo gli iscritti a una lista</option>}
            </select>
            {spec.filter && 'group' in spec.filter && (
              <GroupEditor
                group={spec.filter.group}
                depth={1}
                catalog={filterCatalog[source.entity]}
                choices={{ tags: choices.tags, segments: entitySegments, companies: choices.companies }}
                onChange={(g: FilterGroup) => set({ filter: { group: g } })}
              />
            )}
            {spec.filter && 'segmentId' in spec.filter && (
              <select
                aria-label="Segmento"
                className={selectClass}
                value={spec.filter.segmentId}
                onChange={e => set({ filter: { segmentId: e.target.value } })}
              >
                {entitySegments.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
            {spec.filter && 'listId' in spec.filter && (
              <select aria-label="Lista" className={selectClass} value={spec.filter.listId} onChange={e => set({ filter: { listId: e.target.value } })}>
                {choices.lists.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </Panel>

        <Panel title="5. Periodo">
          <div className="space-y-2">
            <select
              aria-label="Periodo"
              className={selectClass}
              value={!spec.period ? 'tutto' : 'preset' in spec.period ? spec.period.preset : 'custom'}
              onChange={e => {
                const v = e.target.value
                if (v === 'custom') {
                  const today = new Date().toISOString().slice(0, 10)
                  set({ period: { from: `${today.slice(0, 4)}-01-01`, to: today } })
                } else set({ period: { preset: v as PeriodPreset } })
              }}
            >
              {PERIOD_PRESETS.map(p => (
                <option key={p} value={p}>
                  {PERIOD_LABEL[p]}
                </option>
              ))}
              <option value="custom">Date scelte</option>
            </select>
            {spec.period && 'from' in spec.period && (
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="report-from">Dal</Label>
                  <Input
                    id="report-from"
                    type="date"
                    value={spec.period.from}
                    onChange={e => e.target.value && set({ period: { ...(spec.period as { from: string; to: string }), from: e.target.value } })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="report-to">Al</Label>
                  <Input
                    id="report-to"
                    type="date"
                    value={spec.period.to}
                    onChange={e => e.target.value && set({ period: { ...(spec.period as { from: string; to: string }), to: e.target.value } })}
                  />
                </div>
              </div>
            )}
            <p className="text-xs text-muted-foreground">Vale per: {source.fields.find(f => f.key === source.dateField)?.label.toLowerCase()}.</p>
          </div>
        </Panel>
      </div>

      <div className="min-w-0 space-y-4">
        <Panel
          title={name || 'Anteprima'}
          actions={
            <div className="flex flex-wrap gap-1" role="group" aria-label="Grafico">
              {chartTypes.map(t => (
                <Button
                  key={t}
                  size="sm"
                  variant={spec.chart.type === t ? 'secondary' : 'ghost'}
                  aria-pressed={spec.chart.type === t}
                  onClick={() => set({ chart: { type: t as ChartType } })}
                >
                  {CHART_LABEL[t]}
                </Button>
              ))}
            </div>
          }
        >
          <div className="space-y-3">
            {(spec.chart.type === 'bar' || spec.chart.type === 'pie') && (
              <div className="flex flex-wrap gap-4 text-sm">
                {spec.chart.type === 'bar' && spec.split.length === 2 && (
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={!!spec.chart.stacked} onChange={e => set({ chart: { ...spec.chart, stacked: e.target.checked } })} />
                    Impilate
                  </label>
                )}
                {spec.chart.type === 'bar' && spec.split.length === 1 && (
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={!!spec.chart.horizontal} onChange={e => set({ chart: { ...spec.chart, horizontal: e.target.checked } })} />
                    Orizzontali
                  </label>
                )}
                {spec.chart.type === 'pie' && (
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={!!spec.chart.donut} onChange={e => set({ chart: { ...spec.chart, donut: e.target.checked } })} />
                    Ciambella
                  </label>
                )}
              </div>
            )}
            {!check.ok ? (
              <p role="alert" className="text-sm text-destructive">
                {check.error}
              </p>
            ) : runError ? (
              <p role="alert" className="text-sm text-destructive">
                {runError}
              </p>
            ) : result ? (
              <ReportChart
                data={result}
                chart={spec.chart}
                title={name || result.measureLabel}
                truncated={result.truncated}
                image={canExport ? { subtitle: periodText(spec.period) } : undefined}
                onSelect={keys => {
                  const row = result.rows.find(r => JSON.stringify(r.keys.slice(0, keys.length)) === JSON.stringify(keys))
                  setPicked({ keys, label: row ? row.labels.slice(0, keys.length).join(' · ') : 'Le persone' })
                }}
              />
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">Preparo l’anteprima…</p>
            )}
            {result && canExport && check.ok && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const r = await exportReportAction(spec, name || result.measureLabel)
                    if (!r.ok) return setMessage({ ok: false, text: r.error })
                    const bytes = Uint8Array.from(atob(r.data.base64), c => c.charCodeAt(0))
                    const a = document.createElement('a')
                    a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
                    a.download = r.data.filename
                    a.click()
                    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
                  })
                }
              >
                Scarica in Excel
              </Button>
            )}
            {result && spec.split.length > 0 && (
              <p className="text-xs text-muted-foreground">Clicca una barra, una fetta o una riga per vedere chi c’è dietro.</p>
            )}
          </div>
        </Panel>

        {canEdit ? (
          <Panel title="Salva il report">
            <form
              className="space-y-3"
              onSubmit={e => {
                e.preventDefault()
                save(false)
              }}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="report-name">Nome</Label>
                  <Input id="report-name" value={name} onChange={e => setName(e.target.value)} maxLength={120} required />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="report-description">Descrizione (facoltativa)</Label>
                  <Textarea id="report-description" rows={1} value={description} onChange={e => setDescription(e.target.value)} maxLength={500} />
                </div>
              </div>
              <fieldset className="space-y-1">
                <legend className="text-sm font-medium">Chi lo vede</legend>
                <p className="text-xs text-muted-foreground">Il titolare e chi lo crea lo vedono sempre. Compaiono solo i ruoli che possono vedere i report.</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-sm">
                  {roles
                    .filter(r => !r.owner)
                    .map(r => (
                      <label key={r.id} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={visibleTo.includes(r.id)}
                          onChange={e => setVisibleTo(v => (e.target.checked ? [...v, r.id] : v.filter(x => x !== r.id)))}
                        />
                        {r.name}
                      </label>
                    ))}
                </div>
              </fieldset>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit" disabled={pending || !check.ok}>
                  Salva il report
                </Button>
                {initial.id && (
                  <Button type="button" variant="outline" disabled={pending || !check.ok} onClick={() => save(true)}>
                    Duplica
                  </Button>
                )}
                {initial.id && canDelete && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="text-destructive"
                    disabled={pending}
                    onClick={() => {
                      if (!window.confirm('Eliminare questo report? Sparisce anche dalle dashboard.')) return
                      startTransition(async () => {
                        const r = await deleteReport(initial.id!)
                        if (!r.ok) return setMessage({ ok: false, text: r.error })
                        router.push('/report')
                      })
                    }}
                  >
                    Elimina
                  </Button>
                )}
                {message && (
                  <p role={message.ok ? 'status' : 'alert'} className={`text-sm ${message.ok ? '' : 'text-destructive'}`}>
                    {message.text}
                  </p>
                )}
              </div>
            </form>
          </Panel>
        ) : (
          <p className="text-sm text-muted-foreground">Puoi cambiare grafico, periodo e divisioni per guardare i dati: le modifiche non si salvano.</p>
        )}
      </div>
      {picked && <PeopleDialog spec={spec} keys={picked.keys} label={picked.label} canMakeSegment={canMakeSegment} onClose={() => setPicked(null)} />}
    </div>
  )
}
