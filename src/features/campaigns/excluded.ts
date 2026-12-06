import type { AudienceResult } from './audience'

// Why people are left out of a campaign, in words: the same lines in step 2 and in the final check.

export type Excluded = AudienceResult['excluded']

const REASONS: [keyof Excluded, string][] = [
  ['noConsent', 'senza consenso alle email'],
  ['unsubscribed', 'si è disiscritta dalla lista'],
  ['noEmail', 'senza indirizzo email'],
  ['blocked', 'indirizzo bloccato perché un’email è rimbalzata'],
  ['inTrash', 'nel cestino'],
  ['excludedByRule', 'tra le persone escluse'],
  ['sameEmail', 'stessa email di un’altra persona'],
  ['overAdvice', 'tolte perché hanno già ricevuto molte email questa settimana'],
]

export const excludedLines = (e: Excluded): string[] =>
  REASONS.filter(([k]) => e[k] > 0).map(([k, label]) => `${e[k].toLocaleString('it-IT')} ${e[k] === 1 ? 'esclusa' : 'escluse'}: ${label}`)

export const peopleText = (n: number) => (n === 1 ? '1 persona' : `${n.toLocaleString('it-IT')} persone`)
