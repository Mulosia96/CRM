import { depthOf, flatten, LIMITS, newStepId, type Step } from './schema'

// Changes to the steps made by the flow editor, without touching the original array.

/** Where a new step goes: in the main row or on one side of a branch, at an index. */
export type Place = { branchId: string | null; side?: 'yes' | 'no'; index: number }

function mapLists(steps: Step[], fn: (list: Step[], branchId: string | null, side?: 'yes' | 'no') => Step[]): Step[] {
  const walk = (list: Step[], branchId: string | null, side?: 'yes' | 'no'): Step[] =>
    fn(list, branchId, side).map(s => (s.type === 'branch' ? { ...s, yes: walk(s.yes, s.id, 'yes'), no: walk(s.no, s.id, 'no') } : s))
  return walk(steps, null)
}

export function insertStep(steps: Step[], at: Place, step: Step): Step[] {
  return mapLists(steps, (list, branchId, side) => {
    if (branchId !== at.branchId || (at.branchId !== null && side !== at.side)) return list
    const next = list.slice()
    next.splice(Math.max(0, Math.min(at.index, list.length)), 0, step)
    return next
  })
}

export function removeStep(steps: Step[], id: string): Step[] {
  return mapLists(steps, list => list.filter(s => s.id !== id))
}

/** Where a step is now: its row and its index there. */
export function placeOf(steps: Step[], id: string): Place | null {
  let found: Place | null = null
  mapLists(steps, (list, branchId, side) => {
    const index = list.findIndex(s => s.id === id)
    if (index >= 0) found = { branchId, side, index }
    return list
  })
  return found
}

/** The ids of a step and of everything inside it (for a "if… then…", both sides). */
export function idsInside(step: Step): Set<string> {
  return new Set(flatten([step]).map(s => s.id))
}

/**
 * Moves a step (with what is inside it) to another arrow, also into or out of a side of a "if… then…".
 * Null when the move is not possible: into itself, or past the deepest "if… then…" allowed.
 */
export function moveStep(steps: Step[], id: string, to: Place): Step[] | null {
  const from = placeOf(steps, id)
  const step = flatten(steps).find(s => s.id === id)
  if (!from || !step) return null
  if (to.branchId !== null && idsInside(step).has(to.branchId)) return null
  const sameRow = from.branchId === to.branchId && (from.branchId === null || from.side === to.side)
  // Dropped on the arrow just above or below itself: nothing changes.
  if (sameRow && (to.index === from.index || to.index === from.index + 1)) return steps
  const index = sameRow && to.index > from.index ? to.index - 1 : to.index
  const next = insertStep(removeStep(steps, id), { ...to, index }, step)
  return depthOf(next) > LIMITS.depth ? null : next
}

/** Removes a "if… then…" keeping the steps of one side in its place (or none). */
export function removeBranchKeeping(steps: Step[], id: string, keep: 'yes' | 'no' | null): Step[] {
  return mapLists(steps, list => list.flatMap(s => (s.id !== id ? [s] : s.type === 'branch' && keep ? s[keep] : [])))
}

export function replaceStep(steps: Step[], id: string, step: Step): Step[] {
  return mapLists(steps, list => list.map(s => (s.id === id ? (s.type === 'branch' && step.type === 'branch' ? { ...step, yes: s.yes, no: s.no } : step) : s)))
}

/** A new step of a type, with an id not used yet. */
export function blankStep(type: Step['type'], steps: Step[], defaults: { emailId?: string; tagId?: string; listId?: string } = {}): Step {
  const used = new Set(flatten(steps).map(s => s.id))
  let id = newStepId()
  while (used.has(id)) id = newStepId()
  switch (type) {
    case 'email':
      return { id, type, emailId: defaults.emailId ?? '' }
    case 'wait':
      return { id, type, days: 1 }
    case 'branch':
      return { id, type, condition: { match: 'all', conditions: [{ field: 'email.clicked_previous', op: 'eq', value: true }] }, yes: [], no: [] }
    case 'tag':
      return { id, type, action: 'add', tagId: defaults.tagId ?? '' }
    case 'stage':
      return { id, type, stage: 'sql' }
    case 'list':
      return { id, type, action: 'subscribe', listId: defaults.listId ?? '' }
    case 'notify':
      return { id, type, to: { role: 'owner' }, message: 'Chiama {{nome|questo cliente}}' }
    case 'reminder':
      return { id, type, title: 'Richiamare {{nome|il cliente}}', inDays: 0, assignTo: 'deal_owner' }
    case 'task':
      return { id, type, title: 'Contattare {{nome|il cliente}}', inDays: 1, assignTo: 'owner', priority: 'normal' }
    case 'end':
      return { id, type }
  }
}

/** Steps of the old version that are not in the new one (who waits on them moves on). */
export function removedSteps(oldSteps: Step[], newSteps: Step[]): string[] {
  const now = new Set(flatten(newSteps).map(s => s.id))
  return flatten(oldSteps)
    .map(s => s.id)
    .filter(id => !now.has(id))
}
