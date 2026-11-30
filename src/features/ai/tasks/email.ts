import 'server-only'
import { randomUUID } from 'node:crypto'
import { and, eq, isNull } from 'drizzle-orm'
import { z } from 'zod'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { accounts, contacts } from '@/db/schema'
import { blockSchema, type Block } from '@/features/email/blocks'
import { MERGE_FIELDS } from '@/features/email/merge'
import { requirePermission } from '@/features/members/permissions'
import { getQuote } from '@/features/sales/quotes'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { creditsFor } from '../credits'
import { runAiTask, toneOf } from '../run'

// Bozze di email (plan tappa 9, Task 5): the AI writes, the person chooses and edits. Nothing is ever queued here:
// a campaign still leaves only from its summary, a quote and a single email only from their dialogs.

export const BRIEF_MAX = 1000
export type DraftLength = 'breve' | 'media' | 'lunga'
const LENGTH_TEXT: Record<DraftLength, string> = { breve: 'breve (2 paragrafi corti)', media: 'media (3 paragrafi)', lunga: 'lunga (4-5 paragrafi)' }

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** {{…}} fields used in a text that the CRM does not know. */
export function unknownFields(text: string): string[] {
  return [...text.matchAll(/\{\{\s*(\w+)(?:\|[^}]*)?\}\}/g)].map(m => m[1]).filter(f => !(MERGE_FIELDS as readonly string[]).includes(f))
}

async function businessName(accountId: string): Promise<string> {
  const [a] = await adminDb.select({ name: accounts.name, business: accounts.business }).from(accounts).where(eq(accounts.id, accountId))
  return a?.business.legalName || a?.name || ''
}

const toneLine = (tone: string) => (tone ? `Tono dell'attività, scritto dal titolare: ${tone}` : 'Tono dell’attività: cordiale e semplice, dai del tu ai clienti.')

// ——— Campaigns and automation emails ———

const CAMPAIGN_SYSTEM = `Sei l'assistente di un CRM italiano per piccole attività (negozi, B&B, ristoranti, professionisti). Scrivi bozze di email promozionali in italiano corretto e naturale.

Rispondi con due bozze diverse tra loro (per esempio una più diretta e una più calda), ognuna con:
- subject: oggetto, al massimo 70 caratteri, senza parole da spam (GRATIS in maiuscolo, troppi punti esclamativi);
- preheader: la riga di anteprima accanto all'oggetto, al massimo 100 caratteri;
- heading: il titolo dentro l'email;
- paragraphs: i paragrafi del testo, senza HTML;
- button_label: il testo del pulsante (vuoto se non serve);
- button_link: "{{sito}}" per mandare al sito dell'attività, oppure un indirizzo https:// che compare nella richiesta, oppure vuoto.

Regole:
- Usa il tono dell'attività indicato nella richiesta.
- Puoi usare solo questi campi automatici, scritti esattamente così: {{nome}} (nome della persona; scrivi {{nome|ciao}} o simili per quando manca), {{attivita}} (nome dell'attività), {{punti}}, {{livello}}, {{premio}}, {{sito}}. Nessun altro campo tra graffe.
- Non inventare prezzi, sconti, date o condizioni che non sono nella richiesta.
- Non scrivere il link di disiscrizione né il piè di pagina: li aggiunge il CRM.`

const campaignSchema = z.object({
  drafts: z
    .array(
      z.object({
        subject: z.string(),
        preheader: z.string(),
        heading: z.string(),
        paragraphs: z.array(z.string()),
        button_label: z.string(),
        button_link: z.string(),
      }),
    )
    .min(1)
    .max(3),
})

export type EmailDraft = { subject: string; preheader: string; blocks: Block[] }

function fakeCampaign(input: string): z.infer<typeof campaignSchema> {
  const about = input.slice(input.lastIndexOf('Cosa vuole dire:') + 16).trim().split('\n')[0].slice(0, 60)
  if (about.includes('[[campo inventato]]'))
    return { drafts: [{ subject: 'Ciao {{cognome}}', preheader: '', heading: 'x', paragraphs: ['x'], button_label: '', button_link: '' }] }
  return {
    drafts: [
      {
        subject: `Una novità per te: ${about}`,
        preheader: 'Ti aspettiamo',
        heading: 'Ciao {{nome|a te}}!',
        paragraphs: [`Abbiamo pensato a te: ${about}.`, 'Ti aspettiamo da {{attivita}}.'],
        button_label: 'Scopri di più',
        button_link: '{{sito}}',
      },
      {
        subject: `${about}: non perderla`,
        preheader: 'Solo per i nostri clienti',
        heading: 'Una proposta per te',
        paragraphs: [`${about}.`, 'Rispondi a questa email per sapere di più.'],
        button_label: '',
        button_link: '',
      },
    ],
  }
}

function draftBlocks(d: z.infer<typeof campaignSchema>['drafts'][number], links: string[]): Block[] | string {
  const all = [d.subject, d.preheader, d.heading, ...d.paragraphs, d.button_label].join('\n')
  const bad = unknownFields(all)
  if (bad.length) return `La bozza usava un campo che il CRM non conosce ({{${bad[0]}}})`
  const blocks: unknown[] = [{ id: randomUUID(), type: 'heading', text: d.heading.trim() || d.subject.trim(), align: 'left' }]
  for (const p of d.paragraphs.map(x => x.trim()).filter(Boolean)) blocks.push({ id: randomUUID(), type: 'text', html: `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`, align: 'left' })
  const link = d.button_link.trim()
  if (d.button_label.trim() && link && (link === '{{sito}}' || links.includes(link)))
    blocks.push({ id: randomUUID(), type: 'button', label: d.button_label.trim().slice(0, 80), href: link, align: 'center' })
  const parsed = z.array(blockSchema).safeParse(blocks)
  return parsed.success ? parsed.data : 'La bozza non è scritta bene'
}

export async function draftCampaignFor(
  ctx: ServiceCtx,
  input: { kind: 'campaign' | 'automation'; brief: string; length: DraftLength },
): Promise<ActionResult<EmailDraft[]>> {
  const denied = requirePermission(ctx, input.kind === 'campaign' ? 'campaigns' : 'automations', 'edit')
  if (denied) return denied
  const brief = input.brief.trim()
  if (!brief) return fail('Scrivi cosa vuoi dire nell’email', 'invalid')
  if (brief.length > BRIEF_MAX) return fail(`Al massimo ${BRIEF_MAX} caratteri`, 'invalid')
  const length = LENGTH_TEXT[input.length] ? input.length : 'media'
  const links = [...brief.matchAll(/https:\/\/[^\s)]+/g)].map(m => m[0])
  const [tone, name] = await Promise.all([toneOf(ctx.accountId), businessName(ctx.accountId)])
  const prompt = [
    `Attività: ${name}.`,
    toneLine(tone),
    `Tipo: ${input.kind === 'campaign' ? 'campagna mandata a un gruppo di clienti' : 'email di un’automazione, mandata da sola al momento giusto'}.`,
    `Lunghezza: ${LENGTH_TEXT[length]}.`,
    `Cosa vuole dire: ${brief}`,
  ].join('\n')
  const out: EmailDraft[] = []
  const r = await runAiTask(ctx, {
    task: 'email',
    credits: creditsFor('email'),
    proposesChanges: false,
    request: { system: CAMPAIGN_SYSTEM, input: prompt, schema: campaignSchema, maxTokens: 8000, fake: fakeCampaign },
    check(a) {
      let firstError: string | null = null
      for (const d of a.drafts) {
        const blocks = draftBlocks(d, links)
        if (typeof blocks === 'string') firstError ??= blocks
        else out.push({ subject: d.subject.trim().slice(0, 150), preheader: d.preheader.trim().slice(0, 150), blocks })
      }
      return out.length ? null : `${firstError ?? 'La bozza non è scritta bene'}: prova a chiederla in un altro modo.`
    },
  })
  return r.ok ? ok(out) : r
}

// ——— Quote reminder and reply to a person: plain text for the existing dialogs ———

const TEXT_SYSTEM = `Sei l'assistente di un CRM italiano per piccole attività. Scrivi un'email breve da una persona dell'attività a un cliente, in italiano corretto e naturale.

Rispondi con subject (oggetto, al massimo 70 caratteri) e text (il messaggio, senza HTML, paragrafi separati da una riga vuota, con saluto finale e il nome dell'attività).

Regole:
- Usa il tono dell'attività indicato nella richiesta.
- Non usare campi tra graffe.
- Non inventare prezzi, sconti, date o promesse che non sono nella richiesta.`

const textSchema = z.object({ subject: z.string(), text: z.string() })
export type TextDraft = { subject: string; text: string }

function fakeText(input: string): TextDraft {
  if (input.includes('[[campo inventato]]')) return { subject: 'x', text: 'Ciao {{nome}}' }
  const first = /Cliente: (\S+)/.exec(input)?.[1]
  return { subject: 'Un saluto', text: `Buongiorno${first && first !== '-' ? ` ${first}` : ''},\n\nvolevo sapere se hai avuto modo di vedere la nostra proposta.\n\nA presto` }
}

function checkText(a: TextDraft): string | null {
  if (/\{\{/.test(a.subject + a.text)) return 'La bozza usava un campo che qui non si può usare: prova di nuovo.'
  if (!a.text.trim()) return 'La bozza è vuota: prova di nuovo.'
  return null
}

const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Rome' })
const euro = (cents: number) => (cents / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })

/** "Sollecito" of a quote already sent: only number, customer's first name, total, validity and days passed. */
export async function draftQuoteReminderFor(ctx: ServiceCtx, quoteId: string, brief = ''): Promise<ActionResult<TextDraft>> {
  const denied = requirePermission(ctx, 'sales', 'send')
  if (denied) return denied
  const q = await withUserDb(ctx.userId, tx => getQuote(tx, ctx.accountId, quoteId))
  if (!q) return fail('Preventivo non trovato', 'not_found')
  const [tone, name] = await Promise.all([toneOf(ctx.accountId), businessName(ctx.accountId)])
  const days = q.sentAt ? Math.max(0, Math.floor((Date.now() - q.sentAt.getTime()) / 86_400_000)) : null
  const prompt = [
    `Attività: ${name}.`,
    toneLine(tone),
    'Scopo: sollecito gentile di un preventivo già mandato, per sapere se il cliente ha domande o decide.',
    `Preventivo: ${q.number ?? 'senza numero'}${q.title ? `, “${q.title}”` : ''}, totale ${euro(q.totalCents)}${q.validUntil ? `, valido fino al ${day(q.validUntil)}` : ''}.`,
    `Mandato ${days === null ? 'di recente' : `${days} giorni fa`}.`,
    `Cliente: ${q.customer?.split(' ')[0] ?? '-'}`,
    brief.trim() ? `Cosa vuole aggiungere: ${brief.trim().slice(0, BRIEF_MAX)}` : '',
  ]
    .filter(Boolean)
    .join('\n')
  return runAiTask(ctx, {
    task: 'email',
    credits: creditsFor('email'),
    proposesChanges: false,
    request: { system: TEXT_SYSTEM, input: prompt, schema: textSchema, maxTokens: 4000, fake: fakeText },
    check: checkText,
  })
}

/** A reply to a person from their page: only their first name and what the user wants to say. */
export async function draftReplyFor(ctx: ServiceCtx, contactId: string, brief: string): Promise<ActionResult<TextDraft>> {
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  const b = brief.trim()
  if (!b) return fail('Scrivi cosa vuoi rispondere', 'invalid')
  if (b.length > BRIEF_MAX) return fail(`Al massimo ${BRIEF_MAX} caratteri`, 'invalid')
  const [c] = await withUserDb(ctx.userId, tx =>
    tx
      .select({ firstName: contacts.firstName })
      .from(contacts)
      .where(and(eq(contacts.id, contactId), eq(contacts.accountId, ctx.accountId), isNull(contacts.deletedAt))),
  )
  if (!c) return fail('Contatto non trovato', 'not_found')
  const [tone, name] = await Promise.all([toneOf(ctx.accountId), businessName(ctx.accountId)])
  const prompt = [`Attività: ${name}.`, toneLine(tone), `Cliente: ${c.firstName?.trim() || '-'}`, `Cosa vuole dire: ${b}`].join('\n')
  return runAiTask(ctx, {
    task: 'email',
    credits: creditsFor('email'),
    proposesChanges: false,
    request: { system: TEXT_SYSTEM, input: prompt, schema: textSchema, maxTokens: 4000, fake: fakeText },
    check: checkText,
  })
}
