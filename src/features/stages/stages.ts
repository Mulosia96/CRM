// Fasi del lead (plan tappa 10, Task 3; choice 3B). No 'server-only': forms, filters and the settings page use it.

export const STAGES = ['subscriber', 'lead', 'mql', 'sql', 'opportunity', 'customer', 'loyal', 'other'] as const
export type Stage = (typeof STAGES)[number]

export const STAGE_LABEL: Record<Stage, string> = {
  subscriber: 'Iscritto',
  lead: 'Lead',
  mql: 'MQL',
  sql: 'SQL',
  opportunity: 'Opportunità',
  customer: 'Cliente',
  loyal: 'Cliente fedele',
  other: 'Altro',
}

/** What each stage means, shown next to the name (MQL and SQL stay in English, as they are used). */
export const STAGE_HELP: Record<Stage, string> = {
  subscriber: 'Si è iscritto alla newsletter: ti conosce, ma non ha ancora chiesto niente.',
  lead: 'Un possibile cliente: ti ha scritto, ha compilato un modulo o l’hai aggiunto tu.',
  mql: 'Interessato secondo il marketing: apre le email, clicca, torna sul sito.',
  sql: 'Pronto per la vendita: ha chiesto un prezzo o un incontro, va chiamato.',
  opportunity: 'C’è una trattativa aperta con lui.',
  customer: 'Ha comprato almeno una volta.',
  loyal: 'Compra spesso: almeno tre ordini completati.',
  other: 'Fornitori, partner e chi non è un cliente: le regole automatiche non lo spostano.',
}

/** The order of the path; "other" is outside it. */
export const STAGE_RANK: Record<Stage, number> = { subscriber: 0, lead: 1, mql: 2, sql: 3, opportunity: 4, customer: 5, loyal: 6, other: -1 }

export const isStage = (v: unknown): v is Stage => typeof v === 'string' && (STAGES as readonly string[]).includes(v)

/** Automatic moves, only forward (choice 3B: on from the start; each one can be switched off). */
export const STAGE_RULES = ['form', 'deal', 'order', 'loyal'] as const
export type StageRule = (typeof STAGE_RULES)[number]
export type StageRules = Partial<Record<StageRule, boolean>>

export const STAGE_RULE_INFO: Record<StageRule, { label: string; text: string }> = {
  form: { label: 'Modulo compilato → Lead', text: 'Chi compila un modulo del sito (non l’iscrizione alla newsletter) diventa Lead.' },
  deal: { label: 'Trattativa aperta → Opportunità', text: 'Quando apri una trattativa con una persona o un’azienda.' },
  order: { label: 'Primo ordine → Cliente', text: 'Al primo ordine completato, dal banco, dal sito o a mano.' },
  loyal: { label: 'Terzo ordine → Cliente fedele', text: 'Al terzo ordine completato.' },
}

export const ruleOn = (rules: StageRules | null | undefined, r: StageRule) => rules?.[r] !== false
