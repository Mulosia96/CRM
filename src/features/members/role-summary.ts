import { ALLOWED, AREA_LABEL, AREAS, type Action, type PermissionSet } from './permissions'

const VERBS: [string, Action][] = [
  ['vede', 'view'],
  ['modifica', 'edit'],
  ['cancella', 'delete'],
  ['esporta', 'export'],
  ['invia o accende', 'send'],
]

/** One line saying what a role can do, in words; "tutto" when an action covers every part where it exists. */
export function roleSummary(p: PermissionSet): string {
  const everywhere: string[] = []
  const some: string[] = []
  for (const [verb, action] of VERBS) {
    const possible = AREAS.filter(a => ALLOWED[a].includes(action))
    const granted = possible.filter(a => p[a]?.includes(action))
    if (granted.length === 0) continue
    if (granted.length === possible.length) everywhere.push(verb)
    else some.push(`${verb}: ${granted.map(a => AREA_LABEL[a].toLowerCase()).join(', ')}`)
  }
  if (everywhere.length === 0 && some.length === 0) return 'Questo ruolo non può fare niente: spunta almeno una casella.'
  const all = everywhere.length > 0 ? [`${everywhere.length > 1 ? everywhere.slice(0, -1).join(', ') + ' e ' + everywhere.at(-1) : everywhere[0]}: tutto`] : []
  return `Questo ruolo ${[...all, ...some].join('; ')}.`
}
