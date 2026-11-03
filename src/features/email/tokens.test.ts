import { describe, expect, test } from 'vitest'
import { readToken, signToken } from './tokens'

describe('signed email tokens', () => {
  test('a token reads back what was signed', () => {
    const payload = { m: '6f1c2c2e-6a3b-4b8e-9d1a-2f3e4d5c6b7a', l: 2, p: 'c' as const }
    expect(readToken(signToken(payload))).toEqual(payload)
  })

  test('one character changed, in the content or in the signature, makes it invalid', () => {
    const t = signToken({ m: 'abc', p: 'u' })
    const [data, sig] = t.split('.')
    // Not the last character of the signature: in base64 it may only carry padding bits.
    const flip = (s: string, i: number) => s.slice(0, i) + (s[i] === 'A' ? 'B' : 'A') + s.slice(i + 1)
    expect(readToken(`${flip(data, 2)}.${sig}`)).toBeNull()
    expect(readToken(`${data}.${flip(sig, 5)}`)).toBeNull()
  })

  test('a token signed with another secret is invalid', () => {
    const t = signToken({ m: 'abc', p: 'o' }, 'un-altro-segreto-di-almeno-32-caratteri!!')
    expect(readToken(t)).toBeNull()
  })

  test('garbage is invalid, not an error', () => {
    expect(readToken('')).toBeNull()
    expect(readToken('non.un.token')).toBeNull()
    expect(readToken('%%%')).toBeNull()
  })
})
