'use client'

import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { AutomationKind } from '@/db/schema'
import type { Trigger, TriggerType } from '@/features/automations/schema'
import { selectClass, type Allowed, type Choices, type Option } from './types'
import { STAGE_LABEL, STAGES } from '@/features/stages/stages'

const STAGE_OPTIONS: Option[] = STAGES.map(s => ({ id: s, name: STAGE_LABEL[s] }))

const LABEL: Partial<Record<TriggerType, string>> = {
  list_joined: 'Si iscrive a una lista',
  segment_entered: 'Entra in un segmento',
  form_submitted: 'Compila un modulo del sito',
  tag_added: 'Riceve un’etichetta',
  stage_changed: 'Cambia fase',
  birthday: 'Compleanno',
  anniversary: 'Anniversario',
  date_field: 'Una data della scheda',
  points_reached: 'Arriva a dei punti',
  reward_unlocked: 'Sblocca un premio',
  level_up: 'Sale di livello',
  first_order: 'Primo ordine',
  order_completed: 'Ogni ordine completato',
  no_order_for: 'Non compra da un po’',
  clicked_campaign: 'Clicca una campagna',
  inactive_email: 'Non apre più le email',
  quote_no_reply: 'Preventivo senza risposta',
  deal_stuck: 'Trattativa ferma',
  event_date: 'La data di un evento',
  contract_ending: 'Un contratto sta per finire',
  manual: 'La metti tu, a mano',
}
const EVENT_PEOPLE: Option[] = [
  { id: 'invited', name: 'Gli invitati' },
  { id: 'registered', name: 'Gli iscritti' },
  { id: 'present', name: 'I presenti' },
]

/** The starts the kind and the parts switched on allow. */
export function triggerTypes(kind: AutomationKind, allowed: Allowed): TriggerType[] {
  if (kind === 'newsletter') return ['audience']
  if (kind === 'sequence') return ['list_joined', 'segment_entered', 'form_submitted']
  const all: TriggerType[] = ['list_joined', 'segment_entered', 'form_submitted', 'tag_added', 'stage_changed', 'birthday', 'anniversary', 'date_field']
  if (allowed.loyalty) all.push('points_reached', 'reward_unlocked', 'level_up')
  if (allowed.orders) all.push('first_order', 'order_completed', 'no_order_for')
  if (allowed.campaigns) all.push('clicked_campaign', 'inactive_email')
  if (allowed.sales) all.push('quote_no_reply', 'deal_stuck')
  if (allowed.events) all.push('event_date')
  if (allowed.contracts) all.push('contract_ending')
  all.push('manual')
  return all
}

/** A start of a type with sensible values (the first list, today, 60 days…). */
export function defaultTrigger(type: TriggerType, c: Choices): Trigger {
  const first = (o: Option[]) => o[0]?.id ?? ''
  switch (type) {
    case 'list_joined':
      return { type, listId: first(c.lists) }
    case 'segment_entered':
      return { type, segmentId: first(c.segments) }
    case 'form_submitted':
      return { type, formId: null }
    case 'tag_added':
      return { type, tagId: first(c.tags) }
    case 'stage_changed':
      return { type, stage: 'customer' }
    case 'birthday':
      return { type, daysBefore: 0 }
    case 'anniversary':
      return { type, of: 'loyalty', daysBefore: 0 }
    case 'date_field':
      return { type, fieldKey: first(c.dateFields), daysBefore: 0, yearly: true }
    case 'points_reached':
      return { type, points: 100 }
    case 'reward_unlocked':
      return { type, rewardId: null }
    case 'level_up':
      return { type, level: null }
    case 'first_order':
    case 'order_completed':
      return { type }
    case 'no_order_for':
      return { type, days: 60 }
    case 'clicked_campaign':
      return { type, campaignId: null }
    case 'inactive_email':
      return { type, emails: 5 }
    case 'audience':
      return { type, lists: [], segments: [] }
    case 'quote_no_reply':
      return { type, days: 7 }
    case 'deal_stuck':
      return { type, days: 14 }
    case 'contract_ending':
      return { type, days: 30, kind: null }
    case 'event_date':
      return { type, eventId: null, statuses: ['registered'], when: 'before', days: 1 }
    case 'manual':
      return { type }
  }
}

function Pick({
  id,
  label,
  value,
  options,
  onChange,
  any,
}: {
  id: string
  label: string
  value: string
  options: Option[]
  onChange: (v: string) => void
  any?: string
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <select id={id} className={selectClass} value={value} onChange={e => onChange(e.target.value)}>
        {any !== undefined && <option value="">{any}</option>}
        {!any && !value && <option value="">Scegli…</option>}
        {options.map(o => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </div>
  )
}

function Num({ id, label, value, min, max, onChange }: { id: string; label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="number" min={min} max={max} value={value} onChange={e => onChange(Number(e.target.value))} />
    </div>
  )
}

function Many({ legend, options, picked, onChange }: { legend: string; options: Option[]; picked: string[]; onChange: (v: string[]) => void }) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-sm font-medium">{legend}</legend>
      {options.length === 0 && <p className="text-sm text-muted-foreground">Nessuna.</p>}
      {options.map(o => (
        <label key={o.id} className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={picked.includes(o.id)}
            onChange={e => onChange(e.target.checked ? [...picked, o.id] : picked.filter(x => x !== o.id))}
          />
          {o.name}
        </label>
      ))}
    </fieldset>
  )
}

/** Where people enter: the type of start and its details. */
export function TriggerEditor({
  kind,
  value,
  onChange,
  choices,
  allowed,
  disabled,
}: {
  kind: AutomationKind
  value: Trigger
  onChange: (t: Trigger) => void
  choices: Choices
  allowed: Allowed
  disabled?: boolean
}) {
  const types = triggerTypes(kind, allowed)
  const t = value
  const set = (patch: Record<string, unknown>) => onChange({ ...t, ...patch } as Trigger)
  return (
    <fieldset disabled={disabled} className="grid min-w-0 gap-3 sm:grid-cols-2">
      {kind !== 'newsletter' && (
        <div className="space-y-1">
          <Label htmlFor="trigger-type">Parte quando una persona…</Label>
          <select id="trigger-type" className={selectClass} value={t.type} onChange={e => onChange(defaultTrigger(e.target.value as TriggerType, choices))}>
            {!types.includes(t.type) && <option value={t.type}>{LABEL[t.type] ?? t.type}</option>}
            {types.map(x => (
              <option key={x} value={x}>
                {LABEL[x]}
              </option>
            ))}
          </select>
        </div>
      )}
      {t.type === 'list_joined' && <Pick id="t-list" label="Lista" value={t.listId} options={choices.lists} onChange={v => set({ listId: v })} />}
      {t.type === 'segment_entered' && (
        <Pick id="t-segment" label="Segmento" value={t.segmentId} options={choices.segments} onChange={v => set({ segmentId: v })} />
      )}
      {t.type === 'form_submitted' && (
        <Pick id="t-form" label="Modulo" value={t.formId ?? ''} options={choices.forms} any="Qualsiasi modulo" onChange={v => set({ formId: v || null })} />
      )}
      {t.type === 'tag_added' && <Pick id="t-tag" label="Etichetta" value={t.tagId} options={choices.tags} onChange={v => set({ tagId: v })} />}
      {t.type === 'stage_changed' && (
        <Pick id="t-stage" label="Fase" value={t.stage ?? ''} options={STAGE_OPTIONS} any="Qualsiasi fase" onChange={v => set({ stage: v || null })} />
      )}
      {(t.type === 'birthday' || t.type === 'anniversary' || t.type === 'date_field') && (
        <Num id="t-before" label="Quanti giorni prima (0 = il giorno stesso)" value={t.daysBefore} min={0} max={30} onChange={v => set({ daysBefore: v })} />
      )}
      {t.type === 'anniversary' && (
        <div className="space-y-1">
          <Label htmlFor="t-of">Anniversario di</Label>
          <select id="t-of" className={selectClass} value={t.of} onChange={e => set({ of: e.target.value })}>
            <option value="loyalty">Iscrizione alla fedeltà</option>
            <option value="first_order">Primo acquisto</option>
          </select>
        </div>
      )}
      {t.type === 'date_field' && (
        <>
          <Pick id="t-field" label="Campo con la data" value={t.fieldKey} options={choices.dateFields} onChange={v => set({ fieldKey: v })} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={t.yearly} onChange={e => set({ yearly: e.target.checked })} />
            Ogni anno
          </label>
        </>
      )}
      {t.type === 'points_reached' && <Num id="t-points" label="Punti" value={t.points} min={1} max={1_000_000} onChange={v => set({ points: v })} />}
      {t.type === 'reward_unlocked' && (
        <Pick
          id="t-reward"
          label="Premio"
          value={t.rewardId ?? ''}
          options={choices.rewards}
          any="Qualsiasi premio"
          onChange={v => set({ rewardId: v || null })}
        />
      )}
      {t.type === 'level_up' && (
        <Pick id="t-level" label="Livello" value={t.level ?? ''} options={choices.levels} any="Qualsiasi livello" onChange={v => set({ level: v || null })} />
      )}
      {t.type === 'no_order_for' && <Num id="t-days" label="Giorni senza ordini" value={t.days} min={7} max={730} onChange={v => set({ days: v })} />}
      {t.type === 'quote_no_reply' && (
        <Num id="t-days" label="Giorni dall’invio senza risposta" value={t.days} min={1} max={90} onChange={v => set({ days: v })} />
      )}
      {t.type === 'contract_ending' && (
        <>
          <Num id="t-days" label="Giorni prima della fine" value={t.days} min={0} max={180} onChange={v => set({ days: v })} />
          <div className="space-y-1.5">
            <Label htmlFor="t-contract-kind">Solo i contratti di questo tipo (vuoto = tutti)</Label>
            <Input id="t-contract-kind" value={t.kind ?? ''} maxLength={40} onChange={e => set({ kind: e.target.value || null })} />
          </div>
        </>
      )}
      {t.type === 'deal_stuck' && <Num id="t-days" label="Giorni ferma nella stessa fase" value={t.days} min={1} max={365} onChange={v => set({ days: v })} />}
      {t.type === 'clicked_campaign' && (
        <Pick
          id="t-campaign"
          label="Campagna"
          value={t.campaignId ?? ''}
          options={choices.campaigns}
          any="Qualsiasi campagna"
          onChange={v => set({ campaignId: v || null })}
        />
      )}
      {t.type === 'inactive_email' && (
        <Num id="t-emails" label="Email di fila senza aperture né clic" value={t.emails} min={3} max={20} onChange={v => set({ emails: v })} />
      )}
      {t.type === 'event_date' && (
        <>
          <Pick id="t-event" label="Evento" value={t.eventId ?? ''} options={choices.events} any="Ogni evento" onChange={v => set({ eventId: v || null })} />
          <Many
            legend="Per chi"
            options={EVENT_PEOPLE}
            picked={t.statuses}
            onChange={v => set({ statuses: EVENT_PEOPLE.map(o => o.id).filter(id => v.includes(id)) })}
          />
          <div className="space-y-1">
            <Label htmlFor="t-when">Quando</Label>
            <select id="t-when" className={selectClass} value={t.when} onChange={e => set({ when: e.target.value })}>
              <option value="before">Prima dell’inizio</option>
              <option value="after">Dopo la fine</option>
            </select>
          </div>
          <Num id="t-days" label="Quanti giorni (0 = il giorno stesso)" value={t.days} min={0} max={60} onChange={v => set({ days: v })} />
        </>
      )}
      {t.type === 'manual' && (
        <p className="text-sm text-muted-foreground sm:col-span-2">
          Accesa, la trovi in “Metti in automazione” sulla scheda di una persona e nell’elenco dei contatti, per chi hai scelto o per tutti quelli del filtro.
        </p>
      )}
      {t.type === 'audience' && (
        <>
          <Many legend="Liste" options={choices.lists} picked={t.lists} onChange={v => set({ lists: v })} />
          <Many legend="Segmenti" options={choices.segments} picked={t.segments} onChange={v => set({ segments: v })} />
        </>
      )}
    </fieldset>
  )
}
