import { describe, expect, test } from 'vitest'
import { moveBlock } from './reorder'

describe('moveBlock', () => {
  test('moves a block to another position', () => expect(moveBlock(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']))
  test('up by one', () => expect(moveBlock(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'c', 'b']))
  test('same position: nothing changes', () => expect(moveBlock(['a', 'b', 'c'], 2, 2)).toEqual(['a', 'b', 'c']))
  test('outside the list: nothing changes', () => {
    expect(moveBlock(['a', 'b'], 0, -1)).toEqual(['a', 'b'])
    expect(moveBlock(['a', 'b'], 1, 5)).toEqual(['a', 'b'])
  })
  test('the original list is not modified', () => {
    const list = ['a', 'b', 'c']
    moveBlock(list, 0, 2)
    expect(list).toEqual(['a', 'b', 'c'])
  })
})
