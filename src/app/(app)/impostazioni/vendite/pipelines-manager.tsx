'use client'

import { useState, useTransition } from 'react'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Panel } from '@/components/layout/panel'
import { addStage, archivePipeline, createPipeline, deleteStage, moveStage, renamePipeline, updateStage } from '@/features/sales/pipeline-actions'
import type { Pipeline, Stage } from '@/features/sales/pipelines'

type Run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) => void

const KIND_LABEL = { open: 'Aperta', won: 'Vinta', lost: 'Persa' } as const

export function PipelinesManager({ pipelines, canManage }: { pipelines: Pipeline[]; canManage: boolean }) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [name, setName] = useState('')
  const run: Run = (fn, after) => {
    setError(null)
    startTransition(async () => {
      const r = await fn()
      if (!r.ok) setError(r.error ?? 'Errore')
      else after?.()
    })
  }
  return (
    <div className="space-y-4">
      {error && (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {pipelines.map(p => (
        <PipelinePanel key={p.id} pipeline={p} canManage={canManage} canArchive={pipelines.length > 1} pending={pending} run={run} />
      ))}
      {canManage && (
        <form
          className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4"
          onSubmit={e => {
            e.preventDefault()
            run(
              () => createPipeline(name),
              () => setName(''),
            )
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="new-pipeline">Nuovo percorso</Label>
            <Input id="new-pipeline" value={name} onChange={e => setName(e.target.value)} placeholder="Per esempio “Lavori su commessa”" className="w-72" />
          </div>
          <Button type="submit" disabled={pending || !name.trim()}>
            Aggiungi il percorso
          </Button>
        </form>
      )}
    </div>
  )
}

function PipelinePanel({
  pipeline,
  canManage,
  canArchive,
  pending,
  run,
}: {
  pipeline: Pipeline
  canManage: boolean
  canArchive: boolean
  pending: boolean
  run: Run
}) {
  const [name, setName] = useState(pipeline.name)
  const [stageName, setStageName] = useState('')
  const open = pipeline.stages.filter(s => s.kind === 'open')
  return (
    <Panel
      aria-label={`Percorso ${pipeline.name}`}
      title={
        canManage ? (
          <form
            className="flex items-center gap-2"
            onSubmit={e => {
              e.preventDefault()
              run(() => renamePipeline(pipeline.id, name))
            }}
          >
            <Input aria-label="Nome del percorso" value={name} onChange={e => setName(e.target.value)} className="h-8 w-60 font-semibold" />
            {name !== pipeline.name && (
              <Button type="submit" size="sm" variant="outline" disabled={pending}>
                Salva il nome
              </Button>
            )}
          </form>
        ) : (
          pipeline.name
        )
      }
      actions={
        canManage &&
        canArchive && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => {
              if (confirm(`Archiviare il percorso “${pipeline.name}”? Le sue trattative restano nei report.`)) run(() => archivePipeline(pipeline.id))
            }}
          >
            Archivia
          </Button>
        )
      }
    >
      <ol className="divide-y rounded-lg border">
        {pipeline.stages.map(s => (
          <StageRow
            key={s.id}
            stage={s}
            others={pipeline.stages.filter(x => x.id !== s.id)}
            openIndex={open.findIndex(x => x.id === s.id)}
            openCount={open.length}
            canManage={canManage}
            pending={pending}
            run={run}
          />
        ))}
      </ol>
      {canManage && (
        <form
          className="mt-3 flex flex-wrap items-end gap-2"
          onSubmit={e => {
            e.preventDefault()
            run(
              () => addStage(pipeline.id, stageName),
              () => setStageName(''),
            )
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor={`stage-${pipeline.id}`}>Nuova fase</Label>
            <Input
              id={`stage-${pipeline.id}`}
              value={stageName}
              onChange={e => setStageName(e.target.value)}
              placeholder="Per esempio “Sopralluogo”"
              className="w-60"
            />
          </div>
          <Button type="submit" variant="outline" disabled={pending || !stageName.trim()}>
            Aggiungi la fase
          </Button>
        </form>
      )}
    </Panel>
  )
}

function StageRow({
  stage,
  others,
  openIndex,
  openCount,
  canManage,
  pending,
  run,
}: {
  stage: Stage
  others: Stage[]
  openIndex: number
  openCount: number
  canManage: boolean
  pending: boolean
  run: Run
}) {
  const [name, setName] = useState(stage.name)
  const [prob, setProb] = useState(stage.probability === null ? '' : String(stage.probability))
  const [deleting, setDeleting] = useState(false)
  const [moveTo, setMoveTo] = useState(others[0]?.id ?? '')
  const changed = name !== stage.name || prob !== (stage.probability === null ? '' : String(stage.probability))
  if (!canManage)
    return (
      <li className="flex items-center justify-between gap-2 p-2 text-sm">
        <span>{stage.name}</span>
        <span className="text-muted-foreground">
          {KIND_LABEL[stage.kind]}
          {stage.probability !== null && ` · ${stage.probability}%`}
        </span>
      </li>
    )
  return (
    <li className="space-y-2 p-2">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={e => {
          e.preventDefault()
          run(() => updateStage(stage.id, name, prob === '' ? null : Number(prob)))
        }}
      >
        <Input aria-label={`Nome della fase ${stage.name}`} value={name} onChange={e => setName(e.target.value)} className="h-8 w-52" />
        <Input
          aria-label={`Probabilità della fase ${stage.name}, in percentuale`}
          inputMode="numeric"
          value={prob}
          onChange={e => setProb(e.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
          placeholder="%"
          className="h-8 w-16"
        />
        <Badge variant="outline">{KIND_LABEL[stage.kind]}</Badge>
        {changed && (
          <Button type="submit" size="sm" variant="outline" disabled={pending}>
            Salva
          </Button>
        )}
        <span className="ml-auto flex items-center gap-1">
          {stage.kind === 'open' && (
            <>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={`Sposta prima ${stage.name}`}
                disabled={pending || openIndex === 0}
                onClick={() => run(() => moveStage(stage.id, -1))}
              >
                <ArrowUp aria-hidden />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={`Sposta dopo ${stage.name}`}
                disabled={pending || openIndex === openCount - 1}
                onClick={() => run(() => moveStage(stage.id, 1))}
              >
                <ArrowDown aria-hidden />
              </Button>
            </>
          )}
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={`Elimina la fase ${stage.name}`}
            disabled={pending}
            onClick={() => setDeleting(d => !d)}
          >
            <Trash2 aria-hidden />
          </Button>
        </span>
      </form>
      {deleting && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted p-2 text-sm">
          <label htmlFor={`move-${stage.id}`}>Le trattative di questa fase vanno in</label>
          <select id={`move-${stage.id}`} className="h-8 rounded-lg border border-input bg-card px-2" value={moveTo} onChange={e => setMoveTo(e.target.value)}>
            {others.map(o => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
          <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={() => run(() => deleteStage(stage.id, moveTo || null))}>
            Elimina la fase
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setDeleting(false)}>
            Annulla
          </Button>
        </div>
      )}
    </li>
  )
}
