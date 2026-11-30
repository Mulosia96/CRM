'use client'

import { STAGE_LABEL, STAGES } from '@/features/stages/stages'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { Step } from '@/features/automations/schema'
import type { FilterCondition, FilterGroup } from '@/features/segments/types'
import { selectClass, type Choices, type Option } from './types'

const WEEKDAYS = ['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica']

/** The conditions of "if… then…" the editor offers; anything else saved before is shown and kept as it is. */
const STAGE_OPTIONS = STAGES.map(s => ({ id: s, name: STAGE_LABEL[s] }))

type Simple = 'clicked' | 'opened' | 'tag' | 'segment' | 'level'
function simpleOf(g: FilterGroup): { kind: Simple; value?: string } | null {
  if (g.conditions.length !== 1 || 'conditions' in g.conditions[0]) return null
  const c = g.conditions[0] as FilterCondition
  if (c.field === 'email.clicked_previous' && c.op === 'eq' && c.value === true) return { kind: 'clicked' }
  if (c.field === 'email.opened_previous' && c.op === 'eq' && c.value === true) return { kind: 'opened' }
  if (c.field === 'tags' && c.op === 'has_tag') return { kind: 'tag', value: String(c.value ?? '') }
  if (c.field === 'segment' && c.op === 'in_segment') return { kind: 'segment', value: String(c.value ?? '') }
  if (c.field === 'loyalty.level' && c.op === 'eq') return { kind: 'level', value: String(c.value ?? '') }
  return null
}
function groupOf(kind: Simple, value: string): FilterGroup {
  const c: FilterCondition =
    kind === 'clicked'
      ? { field: 'email.clicked_previous', op: 'eq', value: true }
      : kind === 'opened'
        ? { field: 'email.opened_previous', op: 'eq', value: true }
        : kind === 'tag'
          ? { field: 'tags', op: 'has_tag', value }
          : kind === 'segment'
            ? { field: 'segment', op: 'in_segment', value }
            : { field: 'loyalty.level', op: 'eq', value }
  return { match: 'all', conditions: [c] }
}

function Pick({ id, label, value, options, onChange }: { id: string; label: string; value: string; options: Option[]; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <select id={id} className={selectClass} value={value} onChange={e => onChange(e.target.value)}>
        {!value && <option value="">Scegli…</option>}
        {options.map(o => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </div>
  )
}

/** The panel that changes the chosen step. */
export function StepEditor({
  step,
  onChange,
  choices,
  disabled,
  onNewEmail,
  onOpenEmail,
}: {
  step: Step
  onChange: (s: Step) => void
  choices: Choices
  disabled?: boolean
  onNewEmail: () => void
  onOpenEmail: (id: string) => void
}) {
  const set = (patch: Record<string, unknown>) => onChange({ ...step, ...patch } as Step)
  const id = `step-${step.id}`
  switch (step.type) {
    case 'email':
      return (
        <fieldset disabled={disabled} className="min-w-0 space-y-3">
          <Pick id={`${id}-email`} label="Email da mandare" value={step.emailId} options={choices.emails} onChange={v => set({ emailId: v })} />
          <div className="flex flex-wrap gap-3 text-sm">
            {step.emailId && (
              <button type="button" className="underline" onClick={() => onOpenEmail(step.emailId)}>
                Scrivi l’email
              </button>
            )}
            <button type="button" className="underline" onClick={onNewEmail}>
              Nuova email
            </button>
          </div>
        </fieldset>
      )
    case 'wait': {
      const mode = step.until ? 'until' : 'for'
      return (
        <fieldset disabled={disabled} className="grid min-w-0 gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor={`${id}-mode`}>Come aspetta</Label>
            <select
              id={`${id}-mode`}
              className={selectClass}
              value={mode}
              onChange={e => onChange(e.target.value === 'until' ? { id: step.id, type: 'wait', until: '10:00' } : { id: step.id, type: 'wait', days: 1 })}
            >
              <option value="for">Per un po’ di tempo</option>
              <option value="until">Fino a un’ora (e un giorno della settimana)</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${id}-days`}>Giorni</Label>
            <Input
              id={`${id}-days`}
              type="number"
              min={0}
              max={365}
              value={step.days ?? 0}
              onChange={e => set({ days: Number(e.target.value) || undefined })}
            />
          </div>
          {mode === 'for' ? (
            <div className="space-y-1">
              <Label htmlFor={`${id}-hours`}>Ore</Label>
              <Input
                id={`${id}-hours`}
                type="number"
                min={0}
                max={23}
                value={step.hours ?? 0}
                onChange={e => set({ hours: Number(e.target.value) || undefined })}
              />
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <Label htmlFor={`${id}-until`}>Alle (ora italiana)</Label>
                <Input id={`${id}-until`} type="time" value={step.until ?? '10:00'} onChange={e => set({ until: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`${id}-weekday`}>Giorno della settimana</Label>
                <select
                  id={`${id}-weekday`}
                  className={selectClass}
                  value={step.weekday ?? ''}
                  onChange={e => set({ weekday: e.target.value ? Number(e.target.value) : undefined })}
                >
                  <option value="">Il primo giorno utile</option>
                  {WEEKDAYS.map((d, i) => (
                    <option key={d} value={i + 1}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
        </fieldset>
      )
    }
    case 'branch': {
      const simple = simpleOf(step.condition)
      if (!simple)
        return (
          <p className="text-sm text-muted-foreground">
            Questa condizione è stata scritta in modo avanzato: resta com’è. Per cambiarla, togli il passo e rifallo.
          </p>
        )
      const options =
        simple.kind === 'tag' ? choices.tags : simple.kind === 'segment' ? choices.segments : simple.kind === 'level' ? choices.levels : ([] as Option[])
      return (
        <fieldset disabled={disabled} className="grid min-w-0 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor={`${id}-cond`}>Se la persona…</Label>
            <select
              id={`${id}-cond`}
              className={selectClass}
              value={simple.kind}
              onChange={e => {
                const kind = e.target.value as Simple
                const first = (kind === 'tag' ? choices.tags : kind === 'segment' ? choices.segments : kind === 'level' ? choices.levels : [])[0]?.id ?? ''
                set({ condition: groupOf(kind, first) })
              }}
            >
              <option value="clicked">ha cliccato l’email precedente</option>
              <option value="opened">ha aperto l’email precedente</option>
              <option value="tag">ha un’etichetta</option>
              <option value="segment">è in un segmento</option>
              {choices.levels.length > 0 && <option value="level">ha un livello della fedeltà</option>}
            </select>
          </div>
          {options.length > 0 && (
            <Pick id={`${id}-value`} label="Quale" value={simple.value ?? ''} options={options} onChange={v => set({ condition: groupOf(simple.kind, v) })} />
          )}
        </fieldset>
      )
    }
    case 'tag':
      return (
        <fieldset disabled={disabled} className="grid min-w-0 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor={`${id}-action`}>Cosa fa</Label>
            <select id={`${id}-action`} className={selectClass} value={step.action} onChange={e => set({ action: e.target.value })}>
              <option value="add">Aggiunge l’etichetta</option>
              <option value="remove">Toglie l’etichetta</option>
            </select>
          </div>
          <Pick id={`${id}-tag`} label="Etichetta" value={step.tagId} options={choices.tags} onChange={v => set({ tagId: v })} />
        </fieldset>
      )
    case 'stage':
      return (
        <fieldset disabled={disabled} className="grid min-w-0 gap-3 sm:grid-cols-2">
          <Pick id={`${id}-stage`} label="Nuova fase" value={step.stage} options={STAGE_OPTIONS} onChange={v => set({ stage: v })} />
          <p className="text-sm text-muted-foreground sm:col-span-2">La persona va in questa fase anche se era più avanti: lo scegli tu.</p>
        </fieldset>
      )
    case 'list':
      return (
        <fieldset disabled={disabled} className="grid min-w-0 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor={`${id}-action`}>Cosa fa</Label>
            <select id={`${id}-action`} className={selectClass} value={step.action} onChange={e => set({ action: e.target.value })}>
              <option value="subscribe">Iscrive alla lista</option>
              <option value="unsubscribe">Toglie dalla lista</option>
            </select>
          </div>
          <Pick id={`${id}-list`} label="Lista" value={step.listId} options={choices.lists} onChange={v => set({ listId: v })} />
        </fieldset>
      )
    case 'notify': {
      const who = 'role' in step.to ? step.to.role : 'users'
      return (
        <fieldset disabled={disabled} className="min-w-0 space-y-3">
          <div className="space-y-1">
            <Label htmlFor={`${id}-who`}>Chi avvisare</Label>
            <select
              id={`${id}-who`}
              className={selectClass}
              value={who}
              onChange={e =>
                set({
                  to:
                    e.target.value === 'users'
                      ? { userIds: choices.users[0] ? [choices.users[0].id] : [] }
                      : { role: e.target.value as 'owner' | 'campaigns_senders' },
                })
              }
            >
              <option value="owner">Il titolare</option>
              <option value="campaigns_senders">Chi manda le campagne</option>
              <option value="users">Un collega</option>
            </select>
          </div>
          {'userIds' in step.to && (
            <Pick id={`${id}-user`} label="Collega" value={step.to.userIds[0] ?? ''} options={choices.users} onChange={v => set({ to: { userIds: [v] } })} />
          )}
          <div className="space-y-1">
            <Label htmlFor={`${id}-msg`}>Messaggio (puoi usare {'{{nome}}'})</Label>
            <Textarea id={`${id}-msg`} rows={3} maxLength={500} value={step.message} onChange={e => set({ message: e.target.value })} />
          </div>
        </fieldset>
      )
    }
    case 'reminder':
    case 'task': {
      const who = step.assignTo === 'deal_owner' || step.assignTo === 'owner' ? step.assignTo : 'user'
      return (
        <fieldset disabled={disabled} className="min-w-0 space-y-3">
          <div className="space-y-1">
            <Label htmlFor={`${id}-title`}>Cosa c’è da fare (puoi usare {'{{nome}}'})</Label>
            <Input id={`${id}-title`} maxLength={200} value={step.title} onChange={e => set({ title: e.target.value })} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor={`${id}-days`}>Per quando (giorni dopo questo passo)</Label>
              <Input
                id={`${id}-days`}
                type="number"
                min={0}
                max={90}
                value={step.inDays}
                onChange={e => set({ inDays: Math.max(0, Math.min(90, Number(e.target.value) || 0)) })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${id}-who`}>Per chi</Label>
              <select
                id={`${id}-who`}
                className={selectClass}
                value={who}
                onChange={e => set({ assignTo: e.target.value === 'user' ? (choices.users[0]?.id ?? 'owner') : e.target.value })}
              >
                <option value="deal_owner">Il responsabile della trattativa</option>
                <option value="owner">Il titolare</option>
                <option value="user">Un collega</option>
              </select>
            </div>
          </div>
          {who === 'user' && <Pick id={`${id}-user`} label="Collega" value={step.assignTo} options={choices.users} onChange={v => set({ assignTo: v })} />}
          {step.type === 'task' && (
            <div className="space-y-1">
              <Label htmlFor={`${id}-prio`}>Priorità</Label>
              <select
                id={`${id}-prio`}
                className={selectClass}
                value={step.priority}
                onChange={e => set({ priority: e.target.value as 'low' | 'normal' | 'high' })}
              >
                <option value="low">Bassa</option>
                <option value="normal">Normale</option>
                <option value="high">Alta</option>
              </select>
            </div>
          )}
        </fieldset>
      )
    }
    case 'end':
      return <p className="text-sm text-muted-foreground">Qui la persona esce dall’automazione.</p>
  }
}
