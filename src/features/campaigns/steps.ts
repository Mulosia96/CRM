import type { Audience, CampaignKind } from '@/db/schema'

// Nuova campagna in 5 passi (plan tappa 11, Task 2): which steps a draft has and what each one still misses.
// Pure: the page, the step bar and the final check use the same rules.

export const STEPS = ['what', 'who', 'content', 'when', 'check'] as const
export type StepKey = (typeof STEPS)[number]

export const STEP_LABEL: Record<StepKey, string> = { what: 'Cosa', who: 'A chi', content: 'Contenuto', when: 'Quando', check: 'Controllo e invio' }

export type DraftFacts = {
  name: string
  kind: CampaignKind
  eventId: string | null
  audience: Audience
  contentChosen: boolean
  subject: string
  plannedAt: Date | null
  /** An issue of a newsletter made by an automation: only the content and the approval. */
  issue: boolean
  /** People who would receive it now; null when not counted. */
  recipients: number | null
}

/** The steps of a draft, in order. An issue of a newsletter has its audience and its time from the automation. */
export function stepsOf(d: Pick<DraftFacts, 'issue'>): StepKey[] {
  return d.issue ? ['content', 'check'] : [...STEPS]
}

/** What is missing in each step (an empty list = the step is done). */
export function missingByStep(d: DraftFacts, now = new Date()): Record<StepKey, string[]> {
  const out: Record<StepKey, string[]> = { what: [], who: [], content: [], when: [], check: [] }
  if (!d.issue) {
    if (!d.name.trim()) out.what.push('Dai un nome alla campagna')
    if (d.kind === 'event' && !d.eventId) out.what.push('Scegli l’evento a cui inviti')
    if (d.audience.lists.length + d.audience.segments.length === 0) out.who.push('Scegli almeno una lista o un segmento')
    else if (d.recipients === 0) out.who.push('Nessuno la riceverebbe: controlla le liste, i segmenti e i consensi')
    if (d.plannedAt && d.plannedAt.getTime() < now.getTime()) out.when.push('L’orario scelto è già passato')
  }
  if (!d.contentChosen) out.content.push('Scegli un modello o la pagina bianca')
  else if (!d.subject.trim()) out.content.push('Scrivi l’oggetto dell’email')
  return out
}

/** Everything missing before sending, with the step to go back to. */
export function missingBeforeSend(d: DraftFacts, now = new Date()): { step: StepKey; text: string }[] {
  const m = missingByStep(d, now)
  return stepsOf(d).flatMap(step => m[step].map(text => ({ step, text })))
}

/** The step from the address (?passo=1..5), limited to the steps of the draft. */
export function stepFromParam(param: unknown, steps: StepKey[]): StepKey {
  const n = Number(param)
  if (!Number.isInteger(n)) return steps[0]
  return STEPS[n - 1] && steps.includes(STEPS[n - 1]) ? STEPS[n - 1] : steps[0]
}

export const stepNumber = (s: StepKey) => STEPS.indexOf(s) + 1
