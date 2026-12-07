import { randomInt } from 'node:crypto'

// Referral codes (tappa 17, Task 4): the first name and 4 characters easy to read aloud (no 0/O, 1/I).

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function makeCode(firstName: string | null | undefined, rnd: (n: number) => number = randomInt): string {
  const name = (firstName ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12)
  let tail = ''
  for (let i = 0; i < 4; i++) tail += LETTERS[rnd(LETTERS.length)]
  return name.length >= 2 ? `${name}-${tail}` : `AMICO-${tail}`
}

/** What the site sends: trimmed, uppercased; null when it cannot be a code. */
export function cleanCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const v = raw.trim().toUpperCase()
  return /^[A-Z0-9-]{4,40}$/.test(v) ? v : null
}
