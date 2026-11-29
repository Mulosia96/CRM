import { describe, expect, it } from 'vitest'
import { signupAllowed } from './signup-allowlist'

describe('signup allowlist', () => {
  it('without a list anyone signs up', () => {
    expect(signupAllowed('chiunque@example.it', '')).toBe(true)
    expect(signupAllowed('chiunque@example.it', undefined)).toBe(true)
  })
  it('with a list only those addresses, whatever the case and spaces', () => {
    expect(signupAllowed(' Simone@Example.it ', 'simone@example.it, altro@example.it')).toBe(true)
    expect(signupAllowed('estraneo@example.it', 'simone@example.it')).toBe(false)
  })
})
