'use client'

import { useRouter } from 'next/navigation'
import { useMemo, useState, useTransition } from 'react'
import { Save } from 'lucide-react'
import { Flow } from '@/components/automations/flow'
import { StepEditor } from '@/components/automations/step-editor'
import { TriggerEditor } from '@/components/automations/trigger-editor'
import { namesOf, selectClass, type Allowed, type Choices } from '@/components/automations/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { AutomationKind, AutomationStatus, Reentry } from '@/db/schema'
import { createAutomationEmail, peopleOnRemovedSteps, saveAutomation } from '@/features/automations/actions'
import { describeSchedule, type Schedule } from '@/features/automations/cadence'
import { blankStep, insertStep, moveStep, removeBranchKeeping, removeStep, replaceStep } from '@/features/automations/edit'
import { describeTrigger } from '@/features/automations/describe'
import { findStep, type Step, type Trigger, type ValidationError } from '@/features/automations/schema'

const WEEKDAYS = ['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica']

function ScheduleEditor({ value, onChange, disabled }: { value: Schedule; onChange: (s: Schedule) => void; disabled: boolean }) {
  const mode = value.every === 'week' ? 'week' : 'day' in value ? 'day' : 'nth'
  const base = { time: value.time, prepareDaysBefore: value.prepareDaysBefore }
  const weekday = 'weekday' in value ? value.weekday : 2
  return (
    <fieldset disabled={disabled} className="grid min-w-0 gap-3 sm:grid-cols-2">
      <legend className="sr-only">Quando esce</legend>
      <div className="space-y-1">
        <Label htmlFor="s-every">Esce</Label>
        <select
          id="s-every"
          className={selectClass}
          value={mode}
          onChange={e =>
            onChange(
              e.target.value === 'week'
                ? { every: 'week', weekday, ...base }
                : e.target.value === 'day'
                  ? { every: 'month', day: 1, ...base }
                  : { every: 'month', nth: 1, weekday, ...base },
            )
          }
        >
          <option value="week">Ogni settimana</option>
          <option value="nth">Ogni mese, in un giorno della settimana</option>
          <option value="day">Ogni mese, in un giorno del mese</option>
        </select>
      </div>
      {mode === 'nth' && 'nth' in value && (
        <div className="space-y-1">
          <Label htmlFor="s-nth">Quale</Label>
          <select
            id="s-nth"
            className={selectClass}
            value={String(value.nth)}
            onChange={e => onChange({ ...value, nth: e.target.value === 'last' ? 'last' : (Number(e.target.value) as 1 | 2 | 3 | 4) })}
          >
            <option value="1">Il primo</option>
            <option value="2">Il secondo</option>
            <option value="3">Il terzo</option>
            <option value="4">Il quarto</option>
            <option value="last">L’ultimo</option>
          </select>
        </div>
      )}
      {mode !== 'day' && (
        <div className="space-y-1">
          <Label htmlFor="s-weekday">Giorno</Label>
          <select id="s-weekday" className={selectClass} value={weekday} onChange={e => onChange({ ...value, weekday: Number(e.target.value) } as Schedule)}>
            {WEEKDAYS.map((d, i) => (
              <option key={d} value={i + 1}>
                {d}
              </option>
            ))}
          </select>
        </div>
      )}
      {mode === 'day' && 'day' in value && (
        <div className="space-y-1">
          <Label htmlFor="s-day">Giorno del mese (fino al 28)</Label>
          <Input id="s-day" type="number" min={1} max={28} value={value.day} onChange={e => onChange({ ...value, day: Number(e.target.value) || 1 })} />
        </div>
      )}
      <div className="space-y-1">
        <Label htmlFor="s-time">Alle (ora italiana)</Label>
        <Input id="s-time" type="time" value={value.time} onChange={e => onChange({ ...value, time: e.target.value })} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="s-prepare">Prepara l’uscita quanti giorni prima</Label>
        <Input
          id="s-prepare"
          type="number"
          min={1}
          max={14}
          value={value.prepareDaysBefore}
          onChange={e => onChange({ ...value, prepareDaysBefore: Number(e.target.value) || 1 })}
        />
      </div>
      <p className="text-sm text-muted-foreground sm:col-span-2">{describeSchedule(value)}. Ogni uscita parte solo se qualcuno la approva.</p>
    </fieldset>
  )
}

/** The editor of an automation: where people enter, the steps, when they can come back. Saved by hand. */
export function AutomationEditor({
  id,
  kind,
  status,
  initial,
  choices: initialChoices,
  allowed,
  people,
  initialErrors,
  canEdit,
}: {
  id: string
  kind: AutomationKind
  status: AutomationStatus
  initial: { trigger: Trigger; steps: Step[]; reentry: Reentry; reentryDays: number | null; schedule: Schedule | null }
  choices: Choices
  allowed: Allowed
  people: Record<string, number>
  initialErrors: ValidationError[]
  canEdit: boolean
}) {
  const router = useRouter()
  const [trigger, setTrigger] = useState(initial.trigger)
  const [steps, setSteps] = useState(initial.steps)
  const [reentry, setReentry] = useState(initial.reentry)
  const [reentryDays, setReentryDays] = useState(initial.reentryDays ?? 30)
  const [schedule, setSchedule] = useState(initial.schedule)
  const [choices, setChoices] = useState(initialChoices)
  const [selected, setSelected] = useState<string | null>(initial.steps[0]?.id ?? null)
  const [errors, setErrors] = useState(initialErrors)
  const [dirty, setDirty] = useState(false)
  const [confirm, setConfirm] = useState<number | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, startTransition] = useTransition()
  const live = status === 'active' || status === 'paused'
  const names = useMemo(() => namesOf(choices), [choices])
  const byStep = useMemo(() => {
    const m: Record<string, string[]> = {}
    for (const e of errors) if (e.stepId) (m[e.stepId] ??= []).push(e.message)
    return m
  }, [errors])
  const general = errors.filter(e => !e.stepId)

  const change =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v)
      setDirty(true)
      setMessage(null)
    }
  const changeSteps = change(setSteps)
  const current = selected ? findStep(steps, selected) : undefined

  const doSave = (then?: () => void) =>
    startTransition(async () => {
      setConfirm(null)
      const r = await saveAutomation(id, { trigger, steps, reentry, reentryDays, schedule: schedule ?? undefined })
      if (!r.ok) return setMessage({ ok: false, text: r.error })
      setErrors(r.data.errors)
      setDirty(false)
      const moved = r.data.moved > 0 ? ` ${r.data.moved === 1 ? '1 persona è passata' : `${r.data.moved} persone sono passate`} al passo successivo.` : ''
      setMessage({ ok: true, text: r.data.errors.length > 0 ? 'Salvata come bozza: restano delle cose da sistemare.' : `Modifiche salvate.${moved}` })
      if (then) then()
      else router.refresh()
    })

  const save = (then?: () => void) => {
    if (!live) return doSave(then)
    startTransition(async () => {
      const r = await peopleOnRemovedSteps(id, steps)
      if (!r.ok) return setMessage({ ok: false, text: r.error })
      setConfirm(r.data.people)
    })
  }

  const openEmail = (emailId: string) => {
    const go = () => router.push(`/automazioni/${id}/email/${emailId}`)
    if (!dirty || !canEdit) return go()
    if (live) return setMessage({ ok: false, text: 'Salva le modifiche prima di aprire l’email.' })
    doSave(go)
  }

  const newEmail = () =>
    startTransition(async () => {
      const r = await createAutomationEmail(id)
      if (!r.ok) return setMessage({ ok: false, text: r.error })
      const name = `Email ${choices.emails.length + 1}`
      setChoices({ ...choices, emails: [...choices.emails, { id: r.data.id, name }] })
      if (current?.type === 'email') changeSteps(replaceStep(steps, current.id, { ...current, emailId: r.data.id }))
      setMessage({ ok: true, text: `“${name}” creata: scrivila con “Scrivi l’email”.` })
    })

  return (
    <div className="space-y-4">
      {general.length > 0 && (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          <p className="font-medium">Prima di accenderla:</p>
          <ul className="list-disc pl-5">
            {general.map(e => (
              <li key={e.message}>{e.message}</li>
            ))}
          </ul>
        </div>
      )}

      <section aria-labelledby="start-title" className="space-y-3 rounded-xl border bg-card p-4">
        <h2 id="start-title" className="font-semibold">
          {kind === 'newsletter' ? 'A chi va e quando esce' : 'Da dove entrano le persone'}
        </h2>
        <TriggerEditor kind={kind} value={trigger} onChange={change(setTrigger)} choices={choices} allowed={allowed} disabled={!canEdit} />
        {kind === 'newsletter' && schedule && <ScheduleEditor value={schedule} onChange={change(setSchedule)} disabled={!canEdit} />}
        {kind !== 'newsletter' && (
          <fieldset disabled={!canEdit} className="grid min-w-0 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="reentry">Una persona può rientrare?</Label>
              <select id="reentry" className={selectClass} value={reentry} onChange={e => change(setReentry)(e.target.value as Reentry)}>
                <option value="never">No, una volta sola</option>
                <option value="yearly">Una volta all’anno</option>
                <option value="every">Sì, dopo un po’ di giorni</option>
              </select>
            </div>
            {reentry === 'every' && (
              <div className="space-y-1">
                <Label htmlFor="reentry-days">Dopo quanti giorni</Label>
                <Input
                  id="reentry-days"
                  type="number"
                  min={1}
                  max={730}
                  value={reentryDays}
                  onChange={e => change(setReentryDays)(Number(e.target.value) || 1)}
                />
              </div>
            )}
          </fieldset>
        )}
      </section>

      {kind !== 'newsletter' && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <section aria-labelledby="steps-title" className="min-w-0 space-y-2 rounded-xl border bg-card p-4">
            <h2 id="steps-title" className="font-semibold">
              I passi
            </h2>
            {steps.length === 0 && <p className="text-sm text-muted-foreground">Ancora nessun passo. {canEdit && 'Aggiungi il primo con “+”.'}</p>}
            <Flow
              steps={steps}
              names={names}
              start={describeTrigger(trigger, names)}
              people={people}
              errors={byStep}
              selected={selected}
              onSelect={setSelected}
              allowed={allowed}
              editable={canEdit}
              onAdd={(at, type) => {
                const s = blankStep(type, steps, { emailId: choices.emails[0]?.id, tagId: choices.tags[0]?.id, listId: choices.lists[0]?.id })
                changeSteps(insertStep(steps, at, s))
                setSelected(s.id)
              }}
              onRemove={(sid, keep) => {
                changeSteps(keep === undefined ? removeStep(steps, sid) : removeBranchKeeping(steps, sid, keep))
                if (selected === sid) setSelected(null)
              }}
              onMove={(sid, to) => {
                const next = moveStep(steps, sid, to)
                if (!next) return false
                if (next !== steps) changeSteps(next)
                return true
              }}
            />
          </section>
          {/* On a phone the settings of the chosen block come under the diagram, the whole width. */}
          <aside aria-labelledby="step-title" className="h-fit space-y-3 rounded-xl border bg-card p-4 lg:sticky lg:top-4">
            <h2 id="step-title" className="font-semibold">
              Il passo scelto
            </h2>
            {current ? (
              <StepEditor
                step={current}
                onChange={s => changeSteps(replaceStep(steps, s.id, s))}
                choices={choices}
                disabled={!canEdit || pending}
                onNewEmail={newEmail}
                onOpenEmail={openEmail}
              />
            ) : (
              <p className="text-sm text-muted-foreground">Scegli un blocco del diagramma per cambiarlo.</p>
            )}
          </aside>
        </div>
      )}

      {confirm !== null && (
        <div role="alertdialog" aria-labelledby="confirm-title" className="space-y-3 rounded-xl border border-warning/60 bg-warning/10 p-4">
          <h2 id="confirm-title" className="font-semibold">
            Salvi le modifiche di un’automazione accesa?
          </h2>
          <p className="text-sm">
            Valgono subito per chi entra da ora e per chi è già dentro: i passi già fatti restano fatti.
            {confirm > 0 &&
              ` ${confirm === 1 ? '1 persona aspetta' : `${confirm} persone aspettano`} su un passo che togli: ${confirm === 1 ? 'passa' : 'passano'} al passo successivo.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={pending} onClick={() => doSave()}>
              Sì, salva
            </Button>
            <Button variant="outline" disabled={pending} onClick={() => setConfirm(null)}>
              Annulla
            </Button>
          </div>
        </div>
      )}

      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'text-sm font-medium' : 'text-sm text-destructive'}>
          {message.text}
        </p>
      )}
      {canEdit && (
        <div className="sticky bottom-0 flex items-center justify-end gap-3 border-t bg-background/95 py-3">
          {dirty && <span className="text-sm text-muted-foreground">Ci sono modifiche non salvate</span>}
          <Button disabled={pending || !dirty} onClick={() => save()}>
            <Save aria-hidden />
            Salva le modifiche
          </Button>
        </div>
      )}
    </div>
  )
}
