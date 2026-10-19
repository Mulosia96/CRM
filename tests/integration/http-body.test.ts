import { describe, expect, test } from 'vitest'
import { readBody } from '@/features/site-api/http'

describe('readBody', () => {
  test('a body without length that never ends is cut at 100 KB with 413', { timeout: 10_000 }, async () => {
    const chunk = new Uint8Array(16 * 1024).fill(32)
    const endless = new ReadableStream<Uint8Array>({ pull: c => c.enqueue(chunk) })
    const request = new Request('http://localhost/api/forms/x/submit', { method: 'POST', body: endless, duplex: 'half' } as RequestInit)
    const r = await readBody(request)
    expect(r).toBeInstanceOf(Response)
    expect((r as Response).status).toBe(413)
  })

  test('a normal JSON body is read', async () => {
    const r = await readBody(new Request('http://localhost/x', { method: 'POST', body: JSON.stringify({ a: 1 }) }))
    expect(r).toEqual({ body: { a: 1 } })
  })
})
