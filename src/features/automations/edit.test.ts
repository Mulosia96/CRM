import { describe, expect, test } from 'vitest'
import { blankStep, insertStep, removedSteps, removeStep, replaceStep } from './edit'
import { flatten, type Step } from './schema'

const steps: Step[] = [
  { id: 'a', type: 'email', emailId: 'e1' },
  { id: 'b', type: 'branch', condition: { match: 'all', conditions: [] }, yes: [{ id: 'c', type: 'end' }], no: [] },
]

describe('editing the steps', () => {
  test('insert in the main row and on a side of a branch', () => {
    const w: Step = { id: 'w', type: 'wait', days: 5 }
    expect(insertStep(steps, { branchId: null, index: 1 }, w).map(s => s.id)).toEqual(['a', 'w', 'b'])
    const inYes = insertStep(steps, { branchId: 'b', side: 'yes', index: 0 }, w)
    expect(flatten(inYes).map(s => s.id)).toEqual(['a', 'b', 'w', 'c'])
    const inNo = insertStep(steps, { branchId: 'b', side: 'no', index: 0 }, w)
    expect(inNo[1]).toMatchObject({ no: [{ id: 'w' }], yes: [{ id: 'c' }] })
    expect(steps).toHaveLength(2) // the original is untouched
  })

  test('remove and replace, also inside a branch; a branch keeps its sides', () => {
    expect(flatten(removeStep(steps, 'c')).map(s => s.id)).toEqual(['a', 'b'])
    expect(removeStep(steps, 'b').map(s => s.id)).toEqual(['a'])
    const changed = replaceStep(steps, 'b', { id: 'b', type: 'branch', condition: { match: 'any', conditions: [] }, yes: [], no: [] })
    expect(changed[1]).toMatchObject({ condition: { match: 'any' }, yes: [{ id: 'c' }] })
  })

  test('a new step has a new id; removed steps are found', () => {
    const s = blankStep('wait', steps)
    expect(['a', 'b', 'c']).not.toContain(s.id)
    expect(removedSteps(steps, removeStep(steps, 'b'))).toEqual(['b', 'c'])
  })
})
