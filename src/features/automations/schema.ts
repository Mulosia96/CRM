import { z } from 'zod'
import type { Modules } from '@/db/schema'
import { can, type RoleGrant } from '@/features/members/permissions'
import { compileFilter, FilterError, type CompileCtx } from '@/features/segments/compile'
import { isGroup, type FilterCondition, type FilterGroup } from '@/features/segments/types'
import { LEVEL_ORDER } from '@/features/loyalty/rules'
import { BUILT_MODULES } from '@/features/accounts/modules'
import { STAGES, type Stage } from '@/features/stages/stages'

// The start and the steps of an automation (design 2026-11-02 §6.2–6.3), as saved in automations.trigger / .steps.
// No 'server-only': the step editor validates as you type with the same rules.

const uuid = z.string().uuid()
const stepId = z.string().min(1).max(40)
const daysBefore = z.number().int().min(0).max(30).default(0)

export const triggerSchema = z.discriminatedUnion('type', [
  // people and lists
  z.object({ type: z.literal('list_joined'), listId: uuid }),
  z.object({ type: z.literal('segment_entered'), segmentId: uuid }),
  z.object({
    type: z.literal('form_submitted'),
    formId: uuid.nullable().default(null),
  }),
  z.object({ type: z.literal('tag_added'), tagId: uuid }),
  // lead stages (tappa 10): a person reaches a stage (or any change)
  z.object({ type: z.literal('stage_changed'), stage: z.enum(STAGES).nullable().default(null) }),
  // dates
  z.object({ type: z.literal('birthday'), daysBefore }),
  z.object({
    type: z.literal('anniversary'),
    of: z.enum(['loyalty', 'first_order']),
    daysBefore,
  }),
  z.object({
    type: z.literal('date_field'),
    fieldKey: z.string().min(1).max(80),
    daysBefore,
    yearly: z.boolean(),
  }),
  // loyalty
  z.object({
    type: z.literal('points_reached'),
    points: z.number().int().min(1).max(1_000_000),
  }),
  z.object({
    type: z.literal('reward_unlocked'),
    rewardId: uuid.nullable().default(null),
  }),
  z.object({
    type: z.literal('level_up'),
    level: z
      .enum(LEVEL_ORDER.slice(1) as [string, ...string[]])
      .nullable()
      .default(null),
  }),
  // orders
  z.object({ type: z.literal('first_order') }),
  z.object({ type: z.literal('order_completed') }),
  z.object({
    type: z.literal('no_order_for'),
    days: z.number().int().min(7).max(730),
  }),
  // email
  z.object({
    type: z.literal('clicked_campaign'),
    campaignId: uuid.nullable().default(null),
  }),
  z.object({
    type: z.literal('inactive_email'),
    emails: z.number().int().min(3).max(20),
  }),
  // sequences and newsletters: the audience
  z.object({
    type: z.literal('audience'),
    lists: z.array(uuid).max(20),
    segments: z.array(uuid).max(20),
  }),
  // sales (tappa 7), with the sales part on
  z.object({
    type: z.literal('quote_no_reply'),
    days: z.number().int().min(1).max(90),
  }),
  z.object({
    type: z.literal('deal_stuck'),
    days: z.number().int().min(1).max(365),
  }),
  // contracts (tappa 14): some days before the end of an active contract, for its person
  z.object({
    type: z.literal('contract_ending'),
    days: z.number().int().min(0).max(180),
    kind: z.string().trim().max(40).nullable().default(null),
  }),
  // events of the CRM (tappa 11): some days before the start or after the end, for its people (choice 7)
  z.object({
    type: z.literal('event_date'),
    eventId: uuid.nullable().default(null),
    statuses: z
      .array(z.enum(['invited', 'registered', 'present']))
      .min(1)
      .max(3),
    when: z.enum(['before', 'after']),
    days: z.number().int().min(0).max(60),
  }),
  // by hand (tappa 11): from the page of a person or a selection of the contacts
  z.object({ type: z.literal('manual') }),
])
export type Trigger = z.infer<typeof triggerSchema>
export type TriggerType = Trigger['type']

/** Starts that come from something happening (a signal of the database), not from a date or an absence. */
export const EVENT_TRIGGERS: TriggerType[] = [
  'list_joined',
  'form_submitted',
  'tag_added',
  'stage_changed',
  'points_reached',
  'reward_unlocked',
  'level_up',
  'first_order',
  'order_completed',
  'clicked_campaign',
]
/** Starts checked once a day at 6:00 Rome time. */
export const DAILY_TRIGGERS: TriggerType[] = ['birthday', 'anniversary', 'date_field', 'no_order_for', 'inactive_email', 'quote_no_reply', 'deal_stuck', 'event_date', 'contract_ending']
/** Starts tied to a date: their emails do not leave after that day. */
export const DATED_TRIGGERS: TriggerType[] = ['birthday', 'anniversary', 'date_field']

/** Conditions of "if… then…" beyond the segment fields: the person's emails and what made them enter. */
export const EXTRA_CONDITION_FIELDS = ['email.clicked_previous', 'email.opened_previous'] as const
export const isExtraField = (field: string) => (EXTRA_CONDITION_FIELDS as readonly string[]).includes(field) || field.startsWith('enrollment.context.')

const conditionSchema: z.ZodType<FilterCondition> = z.object({
  field: z.string().min(1).max(120),
  op: z.string() as unknown as z.ZodType<FilterCondition['op']>,
  value: z.unknown().optional(),
}) as z.ZodType<FilterCondition>
const groupSchema: z.ZodType<FilterGroup> = z.lazy(() =>
  z.object({
    match: z.enum(['all', 'any']),
    conditions: z
      .array(z.union([groupSchema, conditionSchema]))
      .min(1)
      .max(20),
  }),
)

export type Step =
  | { id: string; type: 'email'; emailId: string }
  | {
      id: string
      type: 'wait'
      days?: number
      hours?: number
      until?: string
      weekday?: number
    }
  | {
      id: string
      type: 'branch'
      condition: FilterGroup
      yes: Step[]
      no: Step[]
    }
  | { id: string; type: 'tag'; action: 'add' | 'remove'; tagId: string }
  /** Puts the person in a stage (tappa 10), forward or back: the business chose it. */
  | { id: string; type: 'stage'; stage: Stage }
  | {
      id: string
      type: 'list'
      action: 'subscribe' | 'unsubscribe'
      listId: string
    }
  | {
      id: string
      type: 'notify'
      to: { userIds: string[] } | { role: 'owner' | 'campaigns_senders' }
      message: string
    }
  | {
      id: string
      type: 'reminder'
      title: string
      /** Due this many days after the step (0 = the same day). */
      inDays: number
      /** Who it is for: the owner of the deal (else the owner of the account), the owner, or one colleague. */
      assignTo: 'deal_owner' | 'owner' | string
    }
  /** An activity of the team (tappa 10, Task 5), about the person; also without the sales part. */
  | {
      id: string
      type: 'task'
      title: string
      inDays: number
      assignTo: 'deal_owner' | 'owner' | string
      priority: 'low' | 'normal' | 'high'
    }
  | { id: string; type: 'end' }
export type StepType = Step['type']

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Ora nel formato 10:00')
export const stepSchema: z.ZodType<Step> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.object({ id: stepId, type: z.literal('email'), emailId: uuid }),
    z.object({
      id: stepId,
      type: z.literal('wait'),
      days: z.number().int().min(0).max(365).optional(),
      hours: z.number().int().min(0).max(23).optional(),
      until: hhmm.optional(),
      weekday: z.number().int().min(1).max(7).optional(),
    }),
    z.object({
      id: stepId,
      type: z.literal('branch'),
      condition: groupSchema,
      yes: z.array(stepSchema),
      no: z.array(stepSchema),
    }),
    z.object({
      id: stepId,
      type: z.literal('tag'),
      action: z.enum(['add', 'remove']),
      tagId: uuid,
    }),
    z.object({ id: stepId, type: z.literal('stage'), stage: z.enum(STAGES) }),
    z.object({
      id: stepId,
      type: z.literal('list'),
      action: z.enum(['subscribe', 'unsubscribe']),
      listId: uuid,
    }),
    z.object({
      id: stepId,
      type: z.literal('notify'),
      to: z.union([z.object({ userIds: z.array(uuid).min(1).max(10) }), z.object({ role: z.enum(['owner', 'campaigns_senders']) })]),
      message: z.string().trim().min(1).max(500),
    }),
    z.object({
      id: stepId,
      type: z.literal('reminder'),
      title: z.string().trim().min(1).max(200),
      inDays: z.number().int().min(0).max(90),
      assignTo: z.union([z.enum(['deal_owner', 'owner']), uuid]),
    }),
    z.object({
      id: stepId,
      type: z.literal('task'),
      title: z.string().trim().min(1).max(200),
      inDays: z.number().int().min(0).max(90),
      assignTo: z.union([z.enum(['deal_owner', 'owner']), uuid]),
      priority: z.enum(['low', 'normal', 'high']),
    }),
    z.object({ id: stepId, type: z.literal('end') }),
  ]),
) as z.ZodType<Step>

export const LIMITS = {
  steps: 30,
  depth: 2,
  activePerAccount: 20,
  maxWaitDays: 365,
} as const

/** Every step in order, the branches walked "yes" first then "no". */
export function flatten(steps: Step[]): Step[] {
  return steps.flatMap(s => (s.type === 'branch' ? [s, ...flatten(s.yes), ...flatten(s.no)] : [s]))
}

export function findStep(steps: Step[], id: string): Step | undefined {
  return flatten(steps).find(s => s.id === id)
}

export function depthOf(steps: Step[]): number {
  return Math.max(0, ...steps.map(s => (s.type === 'branch' ? 1 + Math.max(depthOf(s.yes), depthOf(s.no)) : 0)))
}

/**
 * The path of a step: the list of [list, index] from the top. Used to find what comes after it,
 * also when the branch it was in is over (then the step after the branch).
 */
function pathOf(steps: Step[], id: string): { list: Step[]; index: number }[] | null {
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i]
    if (s.id === id) return [{ list: steps, index: i }]
    if (s.type === 'branch') {
      for (const side of [s.yes, s.no]) {
        const inner = pathOf(side, id)
        if (inner) return [{ list: steps, index: i }, ...inner]
      }
    }
  }
  return null
}

/** The id of the step after `stepId` (for a branch, the first step of the side taken); null at the end. */
export function nextStepAfter(steps: Step[], stepId: string, branchTaken?: 'yes' | 'no'): string | null {
  const path = pathOf(steps, stepId)
  if (!path) return null
  const here = path[path.length - 1]
  const step = here.list[here.index]
  if (step.type === 'branch' && branchTaken) {
    const side = branchTaken === 'yes' ? step.yes : step.no
    if (side.length > 0) return side[0].id
  }
  // the next one in the same list, otherwise climb out of the branches
  for (let level = path.length - 1; level >= 0; level--) {
    const { list, index } = path[level]
    if (index + 1 < list.length) return list[index + 1].id
  }
  return null
}

/** The first step of the automation (null when there are none). */
export const firstStep = (steps: Step[]): string | null => steps[0]?.id ?? null

/**
 * Where a person waiting on a step that no longer exists goes: the first step after it in the version they started,
 * that still exists in the new steps (design §6.5: changes apply to the steps not done yet).
 */
export function resumeAfterDeleted(oldSteps: Step[], newSteps: Step[], missingId: string): string | null {
  const exists = new Set(flatten(newSteps).map(s => s.id))
  let id: string | null = nextStepAfter(oldSteps, missingId)
  while (id && !exists.has(id)) id = nextStepAfter(oldSteps, id)
  return id
}

export type ValidationCtx = {
  modules: Modules
  role: RoleGrant
  /** Ids that exist in the account. */
  emails: Set<string>
  lists: Set<string>
  segments: Set<string>
  tags: Set<string>
  forms: Set<string>
  rewards: Set<string>
  campaigns: Set<string>
  /** Custom date fields of people (date_field start). */
  dateFields: Set<string>
  /** Events of the account (event_date start); without it the id is not checked. */
  events?: Set<string>
  /** Members of the account (reminder step for one colleague); without it the id is not checked. */
  users?: Set<string>
  /** For checking the conditions of the branches with the segment rules; without it only the shape is checked. */
  compile?: CompileCtx
}

export type ValidationError = { stepId?: string; message: string }

/** Everything that must hold to save (and to switch on) an automation. */
export function validateAutomation(
  input: {
    kind: 'sequence' | 'newsletter' | 'trigger'
    trigger: unknown
    steps: unknown
  },
  ctx: ValidationCtx,
): { ok: true; trigger: Trigger; steps: Step[] } | { ok: false; errors: ValidationError[] } {
  const errors: ValidationError[] = []
  const t = triggerSchema.safeParse(input.trigger)
  const s = z.array(stepSchema).safeParse(input.steps)
  if (!t.success) errors.push({ message: 'La partenza non è valida' })
  if (!s.success) {
    errors.push({ message: 'Uno dei passi non è valido' })
    return { ok: false, errors }
  }
  const steps = s.data
  const all = flatten(steps)

  if (t.success) {
    const tr = t.data
    if ((tr.type === 'quote_no_reply' || tr.type === 'deal_stuck') && !(BUILT_MODULES.has('sales') && ctx.modules.sales))
      errors.push({ message: 'Questa partenza richiede le trattative accese' })
    if (tr.type === 'contract_ending' && !ctx.modules.contracts) errors.push({ message: 'Questa partenza richiede i contratti accesi' })
    if (tr.type === 'list_joined' && !ctx.lists.has(tr.listId)) errors.push({ message: 'La lista di partenza non esiste' })
    if (tr.type === 'segment_entered' && !ctx.segments.has(tr.segmentId)) errors.push({ message: 'Il segmento di partenza non esiste' })
    if (tr.type === 'tag_added' && !ctx.tags.has(tr.tagId)) errors.push({ message: 'L’etichetta di partenza non esiste' })
    if (tr.type === 'form_submitted' && tr.formId && !ctx.forms.has(tr.formId)) errors.push({ message: 'Il modulo di partenza non esiste' })
    if (tr.type === 'reward_unlocked' && tr.rewardId && !ctx.rewards.has(tr.rewardId)) errors.push({ message: 'Il premio non esiste' })
    if (tr.type === 'clicked_campaign' && tr.campaignId && !ctx.campaigns.has(tr.campaignId)) errors.push({ message: 'La campagna non esiste' })
    if (tr.type === 'date_field' && !ctx.dateFields.has(tr.fieldKey)) errors.push({ message: 'Il campo con la data non esiste' })
    if (tr.type === 'event_date' && !ctx.modules.events) errors.push({ message: 'Questa partenza richiede gli eventi accesi' })
    if (tr.type === 'event_date' && tr.eventId && ctx.events && !ctx.events.has(tr.eventId)) errors.push({ message: 'L’evento non esiste' })
    if (['points_reached', 'reward_unlocked', 'level_up'].includes(tr.type) && !ctx.modules.loyalty)
      errors.push({ message: 'Questa partenza richiede la fedeltà accesa' })
    if (['first_order', 'order_completed', 'no_order_for'].includes(tr.type) && !ctx.modules.orders)
      errors.push({ message: 'Questa partenza richiede gli ordini accesi' })
    if (tr.type === 'audience') {
      if (tr.lists.length + tr.segments.length === 0) errors.push({ message: 'Scegli almeno una lista o un segmento' })
      if (tr.lists.some(l => !ctx.lists.has(l))) errors.push({ message: 'Una delle liste non esiste' })
      if (tr.segments.some(x => !ctx.segments.has(x))) errors.push({ message: 'Uno dei segmenti non esiste' })
    }
    if (input.kind === 'sequence' && !['audience', 'list_joined', 'segment_entered', 'form_submitted'].includes(tr.type))
      errors.push({
        message: 'Una sequenza parte da una lista, un segmento o un modulo',
      })
    if (input.kind === 'newsletter' && tr.type !== 'audience') errors.push({ message: 'Una newsletter va a liste o segmenti' })
  }

  if (input.kind !== 'newsletter' && steps.length === 0) errors.push({ message: 'Aggiungi almeno un passo' })
  if (all.length > LIMITS.steps) errors.push({ message: `Al massimo ${LIMITS.steps} passi` })
  if (depthOf(steps) > LIMITS.depth) errors.push({ message: 'Al massimo due “se… allora…” uno dentro l’altro' })
  const seen = new Set<string>()
  for (const step of all) {
    if (seen.has(step.id))
      errors.push({
        stepId: step.id,
        message: 'Due passi con lo stesso codice',
      })
    seen.add(step.id)
    switch (step.type) {
      case 'email':
        if (!ctx.emails.has(step.emailId)) errors.push({ stepId: step.id, message: 'L’email non esiste' })
        break
      case 'wait': {
        const hours = (step.days ?? 0) * 24 + (step.hours ?? 0)
        if (!step.until && hours < 1)
          errors.push({
            stepId: step.id,
            message: 'Un’attesa dura almeno un’ora',
          })
        if ((step.days ?? 0) > LIMITS.maxWaitDays)
          errors.push({
            stepId: step.id,
            message: 'Un’attesa dura al massimo un anno',
          })
        if (step.weekday && !step.until) errors.push({ stepId: step.id, message: 'Scegli anche l’ora' })
        break
      }
      case 'tag':
        if (!can(ctx.role, 'contacts', 'edit'))
          errors.push({
            stepId: step.id,
            message: step.action === 'add' ? 'Non puoi aggiungere etichette' : 'Non puoi togliere etichette',
          })
        else if (!ctx.tags.has(step.tagId)) errors.push({ stepId: step.id, message: 'L’etichetta non esiste' })
        break
      case 'stage':
        if (!can(ctx.role, 'contacts', 'edit')) errors.push({ stepId: step.id, message: 'Non puoi cambiare la fase delle persone' })
        break
      case 'list':
        if (!can(ctx.role, 'lists', 'edit'))
          errors.push({
            stepId: step.id,
            message: 'Non puoi cambiare le iscrizioni alle liste',
          })
        else if (!ctx.lists.has(step.listId)) errors.push({ stepId: step.id, message: 'La lista non esiste' })
        break
      case 'branch':
        if (ctx.compile) {
          const plain = segmentPart(step.condition)
          if (plain) {
            try {
              compileFilter(plain, ctx.compile)
            } catch (e) {
              errors.push({
                stepId: step.id,
                message: e instanceof FilterError ? e.message : 'La condizione non è valida',
              })
            }
          }
        }
        break
      case 'reminder':
        if (!ctx.modules.sales) errors.push({ stepId: step.id, message: 'I promemoria richiedono le trattative accese' })
        else if (step.assignTo !== 'deal_owner' && step.assignTo !== 'owner' && ctx.users && !ctx.users.has(step.assignTo))
          errors.push({ stepId: step.id, message: 'Il collega scelto non lavora più con te' })
        break
      case 'task':
        if (!can(ctx.role, 'tasks', 'edit')) errors.push({ stepId: step.id, message: 'Non puoi creare attività' })
        else if (step.assignTo !== 'deal_owner' && step.assignTo !== 'owner' && ctx.users && !ctx.users.has(step.assignTo))
          errors.push({ stepId: step.id, message: 'Il collega scelto non lavora più con te' })
        break
      case 'notify':
      case 'end':
        break
    }
  }
  if (errors.length > 0 || !t.success) return { ok: false, errors }
  return { ok: true, trigger: t.data, steps }
}

/** The part of a condition made of segment fields (the extra fields are checked by the engine); null when none. */
export function segmentPart(g: FilterGroup): FilterGroup | null {
  const conditions = g.conditions
    .map(c => (isGroup(c) ? segmentPart(c) : isExtraField(c.field) ? null : c))
    .filter((c): c is FilterCondition | FilterGroup => c !== null)
  return conditions.length > 0 ? { match: g.match, conditions } : null
}

/** A short id for a new step. */
export function newStepId(): string {
  return Math.random().toString(36).slice(2, 10)
}
