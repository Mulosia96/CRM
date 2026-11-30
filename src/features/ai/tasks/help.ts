import 'server-only'
import { z } from 'zod'
import { guideSectionsFor, searchGuide } from '@/features/guide/read'
import { AREA_LABEL, AREAS, can } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { aiAvailable } from '../provider'
import { runAiTask } from '../run'

// Chiedi all'aiuto (plan tappa 9, Tasks 9 and 10). Every plan and role. The AI answers only from the sections of the
// guide the CRM found, with links; serious cases go to a person. Nothing of the conversation is saved here.

export const HELP_QUESTION_MAX = 1000
export const HELP_HISTORY_MAX = 8

export const SERIOUS_CATEGORIES = ['data', 'login', 'emails', 'payments', 'privacy', 'person_request'] as const
export type SeriousCategory = (typeof SERIOUS_CATEGORIES)[number]
export const SERIOUS_LABEL: Record<SeriousCategory, string> = {
  data: 'Dati spariti o sbagliati',
  login: 'Impossibile entrare',
  emails: 'Email partite per errore',
  payments: 'Pagamenti',
  privacy: 'Privacy',
  person_request: 'Richiesta di una persona sui suoi dati',
}

export type HelpTurn = { role: 'user' | 'assistant'; text: string }
export type HelpLink = { href: string; title: string }
export type HelpAnswer =
  | { mode: 'ai'; answer: string; links: HelpLink[]; found: boolean; serious: SeriousCategory | null }
  /** Without the AI (not configured, questions of the month finished, error): the sections of the guide. */
  | { mode: 'guide'; answer: string; links: HelpLink[]; found: boolean; serious: null }

const SYSTEM = `Sei l'aiuto di un CRM italiano per piccole attività. Rispondi in italiano semplice, in poche frasi, dando del tu.

Regole:
- Rispondi solo con quello che c'è nelle SEZIONI DELLA GUIDA che ricevi. Non inventare funzioni, menu o pulsanti.
- In sources metti i codici delle sezioni che hai usato (per esempio "S2").
- Se la guida non dice come fare, found è false: di' che il CRM non ha questa funzione o che non la trovi nella guida, e suggerisci di scrivere all'assistenza.
- Tieni conto del ruolo della persona: se una cosa non è permessa al suo ruolo, diglielo e suggerisci di chiedere al titolare.
- serious è uno di questi casi gravi, altrimenti "none": data (dati spariti o sbagliati), login (impossibile entrare), emails (email partite per errore), payments (pagamenti o addebiti), privacy (dubbi su privacy e dati personali), person_request (una persona chiede di vedere, correggere o cancellare i suoi dati). Nei casi gravi non provare a risolvere: rispondi solo che passi la richiesta a una persona.`

const schema = z.object({
  answer: z.string(),
  sources: z.array(z.string()),
  found: z.boolean(),
  serious: z.enum(['none', ...SERIOUS_CATEGORIES]),
})

const SERIOUS_WORDS: [SeriousCategory, RegExp][] = [
  ['person_request', /cancellare i suoi dati|i suoi dati|chiede (di|i)/i],
  ['data', /spariti|sparit[oa]|cancellat|\bpers[oi]\b|non (ci sono|trovo) più/i],
  ['login', /non riesc[eo] (a |ad )?(entrare|accedere)|password/i],
  ['emails', /partit[ea] per errore|mandat[ea] per sbaglio|inviat[ea] per errore/i],
  ['payments', /pagament|addebit|fattur|carta/i],
  ['privacy', /privacy|gdpr|garante/i],
]

function fake(input: string): z.infer<typeof schema> {
  const question = input.slice(input.lastIndexOf('DOMANDA:') + 8).trim()
  const serious = SERIOUS_WORDS.find(([, re]) => re.test(question))?.[0]
  if (serious) return { answer: 'Passo la richiesta a una persona.', sources: [], found: true, serious }
  const first = /\[S1\] ([^\n]*)\n([^\n]*)/.exec(input)
  if (!first || /teletrasporto|\[\[non c'è\]\]/i.test(question))
    return { answer: 'Il CRM non ha questa funzione, o non la trovo nella guida. Puoi scrivere all’assistenza.', sources: [], found: false, serious: 'none' }
  return { answer: `Ecco cosa dice la guida (${first[1]}): ${first[2].slice(0, 200)}`, sources: ['S1'], found: true, serious: 'none' }
}

const turns = z
  .array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(4000) }))
  .max(40)
  .transform(t => t.slice(-HELP_HISTORY_MAX))

async function fromGuide(question: string, why: string): Promise<HelpAnswer> {
  const hits = await searchGuide(question, 5)
  return {
    mode: 'guide',
    answer: hits.length ? `${why} Ecco le parti della guida che ne parlano.` : `${why} Non trovo questa domanda nella guida: puoi scrivere all’assistenza.`,
    links: hits.map(h => ({ href: `/guida/${h.slug}${h.id ? `#${h.id}` : ''}`, title: `${h.page}: ${h.heading}` })),
    found: hits.length > 0,
    serious: null,
  }
}

/** One question to the help, with the conversation of the page (the last turns) and where the person is. */
export async function askHelpFor(ctx: ServiceCtx, raw: { question: string; page: string | null; history: unknown }): Promise<ActionResult<HelpAnswer>> {
  const question = raw.question.trim()
  if (!question) return fail('Scrivi la tua domanda', 'invalid')
  if (question.length > HELP_QUESTION_MAX) return fail(`La domanda è troppo lunga: al massimo ${HELP_QUESTION_MAX} caratteri`, 'invalid')
  const history = turns.safeParse(raw.history ?? [])
  if (!history.success) return fail('Conversazione non valida', 'invalid')
  if (!aiAvailable()) return ok(await fromGuide(question, 'L’aiuto con l’IA non è attivo.'))

  const sections = await guideSectionsFor(question)
  const code = (i: number) => `S${i + 1}`
  const areas = AREAS.filter(a => can(ctx.role, a, 'view'))
    .map(a => `${AREA_LABEL[a]}${can(ctx.role, a, 'edit') ? '' : ' (solo vedere)'}`)
    .join(', ')
  const input = [
    `RUOLO: ${ctx.role.owner ? 'titolare' : ctx.role.name}${ctx.role.readOnly ? ', CRM in sola lettura' : ''}. Può usare: ${areas || 'niente'}.`,
    `PAGINA: ${raw.page?.slice(0, 200) ?? 'sconosciuta'}`,
    `SEZIONI DELLA GUIDA:\n${sections.map((s, i) => `[${code(i)}] ${s.page}: ${s.heading}\n${s.text}`).join('\n\n') || '(nessuna)'}`,
    history.data.length ? `CONVERSAZIONE FINORA:\n${history.data.map(t => `${t.role === 'user' ? 'Persona' : 'Aiuto'}: ${t.text.slice(0, 1000)}`).join('\n')}` : '',
    `DOMANDA: ${question}`,
  ]
    .filter(Boolean)
    .join('\n\n')

  const r = await runAiTask(ctx, {
    task: 'help',
    credits: 0,
    proposesChanges: false,
    request: { system: SYSTEM, input, schema, maxTokens: 4000, fake },
    check: a => (a.answer.trim() ? null : 'Non ho una risposta: riprova o scrivi all’assistenza.'),
  })
  if (!r.ok) return r.code === 'limit_reached' || r.code === 'invalid' ? ok(await fromGuide(question, r.error)) : r
  const a = r.data
  const serious = a.serious === 'none' ? null : a.serious
  const links = serious
    ? []
    : [...new Set(a.sources)]
        .map(c => sections[Number(c.replace(/^S/, '')) - 1])
        .filter(s => s !== undefined)
        .map(s => ({ href: s.href, title: `${s.page}: ${s.heading}` }))
  return ok({ mode: 'ai', answer: a.answer.trim().slice(0, 3000), links, found: a.found, serious })
}
