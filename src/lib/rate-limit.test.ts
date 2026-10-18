import { describe, expect, test, vi } from 'vitest'
import { rateLimit } from './rate-limit'

describe('rateLimit', () => {
  test('rateLimit allows 3 then blocks the 4th in the window', () => {
    const key = `k-${Math.random()}`
    expect([1, 2, 3, 4].map(() => rateLimit(key, 3, 60_000))).toEqual([true, true, true, false])
  })

  test('the window slides: after it passes, requests are allowed again', () => {
    vi.useFakeTimers()
    try {
      const key = `k-${Math.random()}`
      rateLimit(key, 1, 1000)
      expect(rateLimit(key, 1, 1000)).toBe(false)
      vi.advanceTimersByTime(1001)
      expect(rateLimit(key, 1, 1000)).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  test('keys are independent', () => {
    const k = `k-${Math.random()}`
    rateLimit(`${k}-a`, 1, 60_000)
    expect(rateLimit(`${k}-b`, 1, 60_000)).toBe(true)
  })
})
