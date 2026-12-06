import 'server-only'
import { and, eq, gte, lte } from 'drizzle-orm'
import { z } from 'zod'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { accounts, events, type SocialChannel } from '@/db/schema'
import { italianOccasions } from '@/features/events/occasions'
import { listOccasions } from '@/features/events/own-occasions'
import { can, requirePermission } from '@/features/members/permissions'
import { CHANNELS, channelLabel, SOCIAL_CHANNELS } from '@/features/social/channels'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { creditsFor } from '../credits'
import { runAiTask, toneOf } from '../run'

// The assistant for the posts (tappa 16, Task 4, choice 5A): it writes, adapts to the other channels and gives ideas
// for the month. To the AI go only the theme, the tone, the name of the business and, for the ideas, the names and
// days of the occasions and events of the month: never data of customers (plan, Global Constraints).

export const TOPIC_MAX = 600
export type PostLength = 'breve' | 'media' | 'lunga'
const LENGTH_TEXT: Record<PostLength, string> = { breve: 'breve (1-2 frasi)', media: 'media (3-5 frasi)', lunga: 'lunga (2-3 paragrafi corti)' }

async function businessName(accountId: string): Promise<string> {
  const [a] = await adminDb.select({ name: accounts.name, business: accounts.business }).from(accounts).where(eq(accounts.id, accountId))
  return a?.name || a?.business.legalName || ''
}

const toneLine = (tone: string) => (tone ? `Tono dell'attività, scritto dal titolare: ${tone}` : 'Tono dell’attività: cordiale e semplice, dai del tu.')
const channelsLine = (channels: SocialChannel[]) =>
  channels.map(c => `${channelLabel(c)} (al massimo ${Math.min(CHANNELS[c].maxText, 2000)} caratteri)`).join(', ')

const RULES = `Regole:
- Italiano corretto e naturale, con il tono dell'attività indicato.
- Non inventare prezzi, sconti, date, premi o condizioni che non sono nella richiesta.
- Niente nomi, email o telefoni di persone: il post è pubblico.
- Niente campi tra graffe e niente link inventati.
- Gli hashtag vanno nella lista hashtags (senza #), non nel testo.`

// ——— "Scrivimi il post" ———

const WRITE_SYSTEM = `Sei l'assistente di un CRM italiano per piccole attività (negozi, B&B, ristoranti, professionisti). Scrivi post per i social dell'attività.

Rispondi con tre proposte diverse tra loro (per esempio una diretta, una calda, una con una domanda ai lettori), ognuna con:
- text: il testo del post, senza hashtag;
- hashtags: da 3 a 6 hashtag adatti, in italiano, senza #.

${RULES}`

const writeSchema = z.object({
  proposals: z
    .array(z.object({ text: z.string(), hashtags: z.array(z.string()) }))
    .min(1)
    .max(3),
})
export type PostProposal = { text: string; hashtags: string[] }

function fakeWrite(input: string): z.infer<typeof writeSchema> {
  const about = input
    .slice(input.lastIndexOf('Tema:') + 5)
    .trim()
    .split('\n')[0]
    .slice(0, 80)
  if (about.includes('[[campo inventato]]')) return { proposals: [{ text: 'Ciao {{nome}}', hashtags: [] }] }
  return {
    proposals: [
      { text: `${about}! Ti aspettiamo.`, hashtags: ['novità', 'tiaspettiamo', 'local'] },
      { text: `Abbiamo una cosa da raccontarti: ${about}. Passa a trovarci!`, hashtags: ['cisivede', 'piccoleattività', 'italia'] },
      { text: `Lo sapevi? ${about}. Scrivici nei commenti cosa ne pensi.`, hashtags: ['domanda', 'community', 'novità'] },
    ],
  }
}

const cleanTag = (t: string) =>
  t
    .replace(/^#+/, '')
    .replace(/[^\p{L}\p{N}_]/gu, '')
    .slice(0, 40)

function checkText(t: string): string | null {
  if (/\{\{/.test(t)) return 'La proposta usava un campo che qui non si può usare: prova di nuovo.'
  if (!t.trim()) return 'La proposta è vuota: prova di nuovo.'
  return null
}

export async function writePostFor(
  ctx: ServiceCtx,
  input: { topic: string; channels: SocialChannel[]; length: PostLength },
): Promise<ActionResult<PostProposal[]>> {
  const denied = requirePermission(ctx, 'social', 'edit')
  if (denied) return denied
  const topic = input.topic.trim()
  if (!topic) return fail('Scrivi di cosa parla il post', 'invalid')
  if (topic.length > TOPIC_MAX) return fail(`Al massimo ${TOPIC_MAX} caratteri`, 'invalid')
  const channels = input.channels.filter(c => (SOCIAL_CHANNELS as readonly string[]).includes(c))
  const length = LENGTH_TEXT[input.length] ? input.length : 'media'
  const [tone, name] = await Promise.all([toneOf(ctx.accountId), businessName(ctx.accountId)])
  const prompt = [
    `Attività: ${name}.`,
    toneLine(tone),
    `Canali: ${channels.length ? channelsLine(channels) : 'Facebook e Instagram'}.`,
    `Lunghezza: ${LENGTH_TEXT[length]}.`,
    `Tema: ${topic}`,
  ].join('\n')
  const out: PostProposal[] = []
  const r = await runAiTask(ctx, {
    task: 'social',
    credits: creditsFor('social'),
    proposesChanges: false,
    request: { system: WRITE_SYSTEM, input: prompt, schema: writeSchema, maxTokens: 4000, fake: fakeWrite },
    check(a) {
      let first: string | null = null
      for (const p of a.proposals) {
        const bad = checkText(p.text)
        if (bad) first ??= bad
        else out.push({ text: p.text.trim().slice(0, 5000), hashtags: [...new Set(p.hashtags.map(cleanTag).filter(Boolean))].slice(0, 10) })
      }
      return out.length ? null : (first ?? 'La proposta non è scritta bene: prova di nuovo.')
    },
  })
  return r.ok ? ok(out) : r
}

// ——— "Adatta agli altri canali" ———

const ADAPT_SYSTEM = `Sei l'assistente di un CRM italiano per piccole attività. Ricevi il testo di un post scritto per un canale e lo riscrivi per altri canali social, rispettando il limite di caratteri di ognuno: più corto e diretto dove serve, più professionale su LinkedIn, senza hashtag su Google, con "link in bio" su Instagram e TikTok se il testo parla di un link.

Rispondi con versions: una voce per ogni canale chiesto, con channel (il nome del canale esattamente come scritto nella richiesta tra parentesi quadre) e text.

${RULES}`

const adaptSchema = z.object({ versions: z.array(z.object({ channel: z.string(), text: z.string() })) })

function fakeAdapt(input: string): z.infer<typeof adaptSchema> {
  const text = input.slice(input.indexOf('Testo:') + 6).trim()
  const wanted = [...input.matchAll(/\[(\w+)\]/g)].map(m => m[1])
  return {
    versions: wanted.map(c => ({
      channel: c,
      text:
        c === 'linkedin'
          ? `Siamo lieti di condividere una novità. ${text}`
          : c === 'google'
            ? text.replace(/#\S+/g, '').trim()
            : text.slice(0, CHANNELS[c as SocialChannel]?.maxText ?? 2000),
    })),
  }
}

export async function adaptPostFor(
  ctx: ServiceCtx,
  input: { text: string; to: SocialChannel[] },
): Promise<ActionResult<Partial<Record<SocialChannel, string>>>> {
  const denied = requirePermission(ctx, 'social', 'edit')
  if (denied) return denied
  const text = input.text.trim()
  if (!text) return fail('Scrivi prima il testo da adattare', 'invalid')
  if (text.length > 5000) return fail('Il testo è troppo lungo da adattare', 'invalid')
  const to = [...new Set(input.to)].filter(c => (SOCIAL_CHANNELS as readonly string[]).includes(c) && c !== 'altro')
  if (to.length === 0) return fail('Scegli almeno un altro canale', 'invalid')
  const [tone, name] = await Promise.all([toneOf(ctx.accountId), businessName(ctx.accountId)])
  const prompt = [
    `Attività: ${name}.`,
    toneLine(tone),
    `Canali da scrivere: ${to.map(c => `${channelLabel(c)} [${c}] (al massimo ${Math.min(CHANNELS[c].maxText, 2000)} caratteri)`).join(', ')}.`,
    `Testo: ${text}`,
  ].join('\n')
  const out: Partial<Record<SocialChannel, string>> = {}
  const r = await runAiTask(ctx, {
    task: 'social',
    credits: creditsFor('social'),
    proposesChanges: false,
    request: { system: ADAPT_SYSTEM, input: prompt, schema: adaptSchema, maxTokens: 4000, fake: fakeAdapt },
    check(a) {
      for (const v of a.versions) {
        const c = v.channel.trim().toLowerCase() as SocialChannel
        if (!to.includes(c) || checkText(v.text)) continue
        out[c] = [...v.text.trim()].slice(0, CHANNELS[c].maxText).join('')
      }
      return Object.keys(out).length ? null : 'Le versioni non sono scritte bene: prova di nuovo.'
    },
  })
  return r.ok ? ok(out) : r
}

// ——— "Idee per il mese" ———

const IDEAS_SYSTEM = `Sei l'assistente di un CRM italiano per piccole attività. Proponi idee di post per i social di un mese, partendo dalle occasioni e dagli eventi dell'attività di quel mese e dal tipo di attività.

Rispondi con ideas: da 4 a 8 idee, ognuna con:
- title: un titolo breve (al massimo 60 caratteri);
- text: una prima bozza del post (2-4 frasi, senza hashtag);
- day: il giorno del mese in cui pubblicarlo, nel formato AAAA-MM-GG, dentro il mese chiesto (qualche giorno prima di un'occasione, non il giorno stesso, salvo auguri).

${RULES}`

const ideasSchema = z.object({
  ideas: z
    .array(z.object({ title: z.string(), text: z.string(), day: z.string() }))
    .min(1)
    .max(8),
})
export type PostIdea = { title: string; text: string; day: string }

function fakeIdeas(input: string): z.infer<typeof ideasSchema> {
  const month = /Mese: (\d{4}-\d{2})/.exec(input)?.[1] ?? '2027-01'
  const items = [...input.matchAll(/^- (\d{4}-\d{2}-\d{2}): (.+)$/gm)].map(m => ({ day: m[1], name: m[2] }))
  const ideas = items.slice(0, 6).map(o => ({ title: `Post per ${o.name}`, text: `Si avvicina ${o.name}: preparati con noi!`, day: o.day }))
  while (ideas.length < 4)
    ideas.push({
      title: `Idea ${ideas.length + 1}`,
      text: 'Raccontaci cosa ti piace di più della nostra attività.',
      day: `${month}-${String(5 + ideas.length * 7).padStart(2, '0')}`,
    })
  return { ideas }
}

export async function monthIdeasFor(ctx: ServiceCtx, month: string): Promise<ActionResult<PostIdea[]>> {
  const denied = requirePermission(ctx, 'social', 'edit')
  if (denied) return denied
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return fail('Mese non valido', 'invalid')
  const first = `${month}-01`
  const [y, m] = month.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
  const seesEvents = can(ctx.role, 'campaigns', 'view')
  const { own, evs } = await withUserDb(ctx.userId, async tx => ({
    own: seesEvents ? await listOccasions(tx, ctx.accountId) : [],
    evs: seesEvents
      ? await tx
          .select({ name: events.name, startsOn: events.startsOn })
          .from(events)
          .where(and(eq(events.accountId, ctx.accountId), gte(events.startsOn, first), lte(events.startsOn, last)))
      : [],
  }))
  const items = [
    ...italianOccasions(y)
      .filter(o => o.date.startsWith(month))
      .map(o => ({ day: o.date, name: o.name })),
    ...own.filter(o => o.month === m).map(o => ({ day: `${month}-${String(o.day).padStart(2, '0')}`, name: `${o.name} (ricorrenza dell’attività)` })),
    ...evs.map(e => ({ day: e.startsOn, name: `${e.name} (evento dell’attività)` })),
  ].sort((a, b) => a.day.localeCompare(b.day))
  const [tone, name] = await Promise.all([toneOf(ctx.accountId), businessName(ctx.accountId)])
  const prompt = [
    `Attività: ${name}.`,
    toneLine(tone),
    `Mese: ${month}`,
    items.length
      ? `Occasioni ed eventi del mese:\n${items.map(i => `- ${i.day}: ${i.name}`).join('\n')}`
      : 'Nessuna occasione segnata in questo mese: proponi idee legate alla stagione e all’attività.',
  ].join('\n')
  const out: PostIdea[] = []
  const r = await runAiTask(ctx, {
    task: 'social',
    credits: creditsFor('social'),
    proposesChanges: false,
    request: { system: IDEAS_SYSTEM, input: prompt, schema: ideasSchema, maxTokens: 6000, fake: fakeIdeas },
    check(a) {
      for (const i of a.ideas) {
        if (checkText(i.text) || !i.title.trim()) continue
        const day = /^\d{4}-\d{2}-\d{2}$/.test(i.day) && i.day >= first && i.day <= last ? i.day : first
        out.push({ title: i.title.trim().slice(0, 120), text: i.text.trim().slice(0, 3000), day })
      }
      return out.length ? null : 'Le idee non sono scritte bene: prova di nuovo.'
    },
  })
  return r.ok ? ok(out) : r
}
