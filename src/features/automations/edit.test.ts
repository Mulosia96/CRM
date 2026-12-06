import { describe, expect, test } from 'vitest'
import { blankStep, insertStep, moveStep, placeOf, removeBranchKeeping, removedSteps, removeStep, replaceStep } from './edit'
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

describe('moving steps on the diagram', () => {
  const ids = (list: Step[] | null) => (list ? flatten(list).map(s => s.id) : null)
  const branch = (id: string, yes: Step[], no: Step[] = []): Step => ({ id, type: 'branch', condition: { match: 'all', conditions: [] }, yes, no })
  const row: Step[] = [
    { id: 'a', type: 'email', emailId: 'e1' },
    { id: 'w', type: 'wait', days: 2 },
    branch('b', [{ id: 'c', type: 'end' }], [{ id: 'd', type: 'wait', days: 1 }]),
  ]

  test('finds where a step is', () => {
    expect(placeOf(row, 'w')).toEqual({ branchId: null, side: undefined, index: 1 })
    expect(placeOf(row, 'd')).toEqual({ branchId: 'b', side: 'no', index: 0 })
    expect(placeOf(row, 'x')).toBeNull()
  })

  test('down and up in the same row; the arrows next to it change nothing', () => {
    expect(ids(moveStep(row, 'a', { branchId: null, index: 2 }))).toEqual(['w', 'a', 'b', 'c', 'd'])
    expect(ids(moveStep(row, 'b', { branchId: null, index: 0 }))).toEqual(['b', 'c', 'd', 'a', 'w'])
    expect(moveStep(row, 'w', { branchId: null, index: 1 })).toBe(row)
    expect(moveStep(row, 'w', { branchId: null, index: 2 })).toBe(row)
  })

  test('into and out of a side of a "if… then…"', () => {
    const inside = moveStep(row, 'w', { branchId: 'b', side: 'yes', index: 1 })
    expect(inside?.[1]).toMatchObject({ id: 'b', yes: [{ id: 'c' }, { id: 'w' }] })
    const out = moveStep(row, 'd', { branchId: null, index: 0 })
    expect(ids(out)).toEqual(['d', 'a', 'w', 'b', 'c'])
    expect(out?.[3]).toMatchObject({ no: [] })
  })

  test('never into itself, never deeper than allowed', () => {
    expect(moveStep(row, 'b', { branchId: 'b', side: 'yes', index: 0 })).toBeNull()
    const deep: Step[] = [branch('x', [branch('y', [])]), branch('z', [])]
    expect(moveStep(deep, 'z', { branchId: 'y', side: 'no', index: 0 })).toBeNull()
    expect(moveStep(deep, 'z', { branchId: 'x', side: 'no', index: 0 })).not.toBeNull()
  })

  test('removing a "if… then…" keeps the side chosen', () => {
    expect(ids(removeBranchKeeping(row, 'b', 'no'))).toEqual(['a', 'w', 'd'])
    expect(ids(removeBranchKeeping(row, 'b', 'yes'))).toEqual(['a', 'w', 'c'])
    expect(ids(removeBranchKeeping(row, 'b', null))).toEqual(['a', 'w'])
  })
})
