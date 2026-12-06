import 'server-only'
import { and, count, desc, eq, isNull, sql } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb, type Tx } from '@/db/client'
import { contacts, tags } from '@/db/schema'
import { recordAudit } from '@/features/audit/record'
import { listCustomFields } from '@/features/custom-fields/service'
import { can, requirePermission } from '@/features/members/permissions'
import { fieldCatalog } from '@/features/segments/fields'
import { filterWhere, saveSegmentFor } from '@/features/segments/service'
import { isGroup, OP_LABEL, type FilterGroup } from '@/features/segments/types'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { filterCatalogText } from '../catalog-text'
import { creditsFor } from '../credits'
import { runAiTask } from '../run'

// Gruppi proposti (plan tappa 9, Task 8). The AI sees only numbers of the whole account (never a name, an email or a
// phone) and the filter catalogue the role may use; every group it proposes is checked and counted like a segment.

export const PROPOSALS_MAX = 6

export type SegmentProposal = { name: string; explanation: string; summary: string; definition: FilterGroup; count: number }

const CONSENT_LABEL: Record<string, string> = { granted: 'dato', revoked: 'revocato', unknown: 'non chiesto' }

/** The filter in words, for the user who ticks the groups to save. */
function describe(def: FilterGroup, labels: Map<string, string>, tagNames: Map<string, string>): string {
  const value = (field: string, v: unknown): string => {
    if (Array.isArray(v)) return v.map(x => value(field, x)).join(' e ')
    if (typeof v === 'boolean') return v ? 'sì' : 'no'
    if (field === 'tags' && typeof v === 'string') return `“${tagNames.get(v) ?? '?'}”`
    if (field.startsWith('consent.') && typeof v === 'string') return CONSENT_LABEL[v] ?? v
    return String(v ?? '')
  }
  return def.conditions
    .map(c => (isGroup(c) ? `(${describe(c, labels, tagNames)})` : `${labels.get(c.field) ?? c.field} ${OP_LABEL[c.op] ?? c.op} ${value(c.field, c.value)}`.trim()))
    .join(def.match === 'all' ? ' e ' : ' oppure ')
}

const SYSTEM = `Sei l'assistente di un CRM italiano per piccole attività. Ricevi solo numeri aggregati sui clienti dell'attività e l'elenco dei filtri disponibili. Proponi fino a 6 gruppi di clienti utili per il marketing (per esempio clienti affezionati, a rischio di non tornare, nuovi da coltivare, iscritti alla raccolta punti senza acquisti recenti).

Per ogni gruppo restituisci:
- name: nome breve in italiano (al massimo 60 caratteri);
- explanation: una frase su chi sono e perché sono utili;
- filter: il filtro come JSON, nella forma {"match":"all"|"any","conditions":[{"field":"...","op":"...","value":...}]}.

Regole:
- Usa solo i campi e gli operatori dell'elenco. Le date si scrivono gg/mm/aaaa (calcolale partendo da OGGI). I numeri sono numeri, i sì/no sono true o false. Per le etichette il valore è l'id dell'etichetta.
- Proponi solo gruppi che i numeri fanno pensare non vuoti.`

const schema = z.object({ groups: z.array(z.object({ name: z.string(), explanation: z.string(), filter: z.string() })) })

const romeDate = (d: Date) => new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d)
const daysAgo = (n: number) => romeDate(new Date(Date.now() - n * 86_400_000))

function fake(input: string): z.infer<typeof schema> {
  const f = (def: FilterGroup) => JSON.stringify(def)
  const groups = [
    { name: 'Con il consenso alle email', explanation: 'Le persone a cui puoi mandare promozioni.', filter: f({ match: 'all', conditions: [{ field: 'consent.email_marketing', op: 'eq', value: 'granted' }] }) },
    { name: 'Da riconquistare', explanation: 'Hanno comprato almeno due volte ma non tornano da più di 90 giorni.', filter: f({ match: 'all', conditions: [{ field: 'orders.count_12m', op: 'gte', value: 2 }, { field: 'orders.last_date', op: 'lt', value: daysAgo(90) }] }) },
    { name: 'Clienti affezionati', explanation: 'Almeno cinque ordini nell’ultimo anno.', filter: f({ match: 'all', conditions: [{ field: 'orders.count_12m', op: 'gte', value: 5 }] }) },
    { name: 'Iscritti senza acquisti', explanation: 'Hanno la tessera punti ma nessun ordine nell’ultimo anno.', filter: f({ match: 'all', conditions: [{ field: 'loyalty.enrolled', op: 'eq', value: true }, { field: 'orders.count_12m', op: 'eq', value: 0 }] }) },
    { name: 'Gruppo sbagliato', explanation: 'Usa un campo che non esiste.', filter: f({ match: 'all', conditions: [{ field: 'campo_inventato', op: 'eq', value: 'x' }] }) },
    { name: 'Gruppo illeggibile', explanation: 'Non è JSON.', filter: input.includes('[[x]]') ? '{' : 'non è un filtro' },
  ]
  return { groups }
}

/** Loose shape check before the real check of compileFilter: a group, conditions as an array, at most 3 levels. */
function asFilterGroup(v: unknown, depth = 0): FilterGroup | null {
  if (depth > 3 || !v || typeof v !== 'object') return null
  const g = v as Record<string, unknown>
  if ((g.match !== 'all' && g.match !== 'any') || !Array.isArray(g.conditions) || g.conditions.length > 10) return null
  for (const c of g.conditions) {
    if (!c || typeof c !== 'object') return null
    if ('conditions' in c) {
      if (!asFilterGroup(c, depth + 1)) return null
    } else if (typeof (c as { field?: unknown }).field !== 'string' || typeof (c as { op?: unknown }).op !== 'string') return null
  }
  return v as FilterGroup
}

const nonEmpty = (def: FilterGroup): boolean => def.conditions.length > 0 && def.conditions.every(c => !isGroup(c) || nonEmpty(c))

async function countWith(tx: Tx, ctx: ServiceCtx, def: FilterGroup): Promise<number | null> {
  let where
  try {
    where = await filterWhere(tx, ctx.accountId, 'contact', def, ctx.role)
  } catch {
    return null
  }
  const [{ n }] = await tx
    .select({ n: count() })
    .from(contacts)
    .where(and(eq(contacts.accountId, ctx.accountId), isNull(contacts.deletedAt), where))
  return n
}

/** Numbers of the whole account, each counted like a segment with the user's role: no person is ever named. */
async function accountNumbers(tx: Tx, ctx: ServiceCtx): Promise<string> {
  const lines: string[] = []
  const add = async (label: string, def: FilterGroup) => {
    const n = await countWith(tx, ctx, def)
    if (n !== null) lines.push(`${label}: ${n}`)
  }
  const all = (...conditions: FilterGroup['conditions']): FilterGroup => ({ match: 'all', conditions })
  const [{ total }] = await tx
    .select({ total: count() })
    .from(contacts)
    .where(and(eq(contacts.accountId, ctx.accountId), isNull(contacts.deletedAt)))
  lines.push(`Contatti in tutto: ${total}`)
  await add('Con consenso alle email promozionali', all({ field: 'consent.email_marketing', op: 'eq', value: 'granted' }))
  await add('Creati negli ultimi 30 giorni', all({ field: 'created_at', op: 'gte', value: daysAgo(30) }))
  if (can(ctx.role, 'orders', 'view')) {
    await add('Nessun ordine negli ultimi 12 mesi', all({ field: 'orders.count_12m', op: 'eq', value: 0 }))
    await add('1 ordine negli ultimi 12 mesi', all({ field: 'orders.count_12m', op: 'eq', value: 1 }))
    await add('Da 2 a 4 ordini negli ultimi 12 mesi', all({ field: 'orders.count_12m', op: 'between', value: [2, 4] }))
    await add('5 ordini o più negli ultimi 12 mesi', all({ field: 'orders.count_12m', op: 'gte', value: 5 }))
    await add('Ultimo ordine negli ultimi 30 giorni', all({ field: 'orders.last_date', op: 'gte', value: daysAgo(30) }))
    await add('Ultimo ordine tra 30 e 90 giorni fa', all({ field: 'orders.last_date', op: 'between', value: [daysAgo(90), daysAgo(30)] }))
    await add('Ultimo ordine più di 90 giorni fa', all({ field: 'orders.last_date', op: 'lt', value: daysAgo(90) }))
    await add('Speso almeno 100 € negli ultimi 12 mesi', all({ field: 'orders.total_12m', op: 'gte', value: 100 }))
    await add('Speso almeno 500 € negli ultimi 12 mesi', all({ field: 'orders.total_12m', op: 'gte', value: 500 }))
  }
  if (can(ctx.role, 'loyalty_desk', 'view')) await add('Iscritti alla raccolta punti', all({ field: 'loyalty.enrolled', op: 'eq', value: true }))
  const provinces = await tx
    .select({ p: sql<string>`upper(${contacts.address}->>'province')`, n: count() })
    .from(contacts)
    .where(and(eq(contacts.accountId, ctx.accountId), isNull(contacts.deletedAt), sql`coalesce(${contacts.address}->>'province', '') <> ''`))
    .groupBy(sql`1`)
    .orderBy(desc(count()))
    .limit(10)
  if (provinces.length) lines.push(`Province più presenti: ${provinces.map(p => `${p.p} ${p.n}`).join(', ')}`)
  const tagRows = await tx
    .select({ id: tags.id, name: tags.name })
    .from(tags)
    .where(eq(tags.accountId, ctx.accountId))
    .limit(20)
  for (const t of tagRows) await add(`Etichetta "${t.name}" (id ${t.id})`, all({ field: 'tags', op: 'has_tag', value: t.id }))
  return lines.join('\n')
}

/** Up to 6 groups, each valid, counted with the user's role and not empty. Nothing is saved here. */
export async function proposeSegmentsFor(ctx: ServiceCtx): Promise<ActionResult<SegmentProposal[]>> {
  const denied = requirePermission(ctx, 'segments', 'edit')
  if (denied) return denied
  const input = await withUserDb(ctx.userId, async tx => {
    const numbers = await accountNumbers(tx, ctx)
    const fields = fieldCatalog('contact', await listCustomFields(tx, ctx.accountId, 'contact'), ctx.role).filter(f => f.type !== 'segment' && f.type !== 'company' && f.type !== 'product')
    return `OGGI: ${romeDate(new Date())}\n\nNUMERI:\n${numbers}\n\nFILTRI DISPONIBILI:\n${filterCatalogText(fields)}`
  })
  // The request to the AI runs outside any transaction; each proposed group is then checked and counted with the role.
  const out: SegmentProposal[] = []
  const r = await runAiTask(ctx, {
    task: 'segments',
    credits: creditsFor('segments'),
    proposesChanges: true,
    request: { system: SYSTEM, input, schema, maxTokens: 8000, fake },
    check: a =>
      withUserDb(ctx.userId, async tx => {
        const fields = fieldCatalog('contact', await listCustomFields(tx, ctx.accountId, 'contact'), ctx.role)
        const labels = new Map(fields.map(f => [f.field, f.label]))
        const tagNames = new Map((await tx.select({ id: tags.id, name: tags.name }).from(tags).where(eq(tags.accountId, ctx.accountId))).map(t => [t.id, t.name]))
        for (const g of a.groups.slice(0, PROPOSALS_MAX)) {
          let parsed: unknown
          try {
            parsed = JSON.parse(g.filter)
          } catch {
            continue
          }
          const def = asFilterGroup(parsed)
          if (!def || !nonEmpty(def)) continue
          const n = await countWith(tx, ctx, def)
          if (!n) continue
          out.push({ name: g.name.trim().slice(0, 60) || 'Gruppo proposto', explanation: g.explanation.trim().slice(0, 300), summary: describe(def, labels, tagNames), definition: def, count: n })
        }
        return out.length ? null : 'Non ho trovato gruppi utili con i dati di adesso: riprova quando avrai più clienti o ordini.'
      }),
  })
  return r.ok ? ok(out) : r
}

const saveInput = z
  .array(z.object({ name: z.string().trim().min(1).max(80), definition: z.custom<FilterGroup>(v => asFilterGroup(v) !== null) }))
  .min(1)
  .max(PROPOSALS_MAX)

/** Saves the ticked groups as dynamic segments (each checked again by saveSegmentFor). */
export async function saveProposedSegmentsFor(ctx: ServiceCtx, raw: unknown): Promise<ActionResult<{ ids: string[] }>> {
  const denied = requirePermission(ctx, 'segments', 'edit')
  if (denied) return denied
  const p = saveInput.safeParse(raw)
  if (!p.success) return fail('Scegli i gruppi da salvare', 'invalid')
  const ids: string[] = []
  for (const g of p.data) {
    const r = await saveSegmentFor(ctx, { name: g.name, objectType: 'contact', kind: 'dynamic', definition: g.definition })
    if (!r.ok) return ids.length ? fail(`${r.error} (salvati ${ids.length} gruppi prima di questo)`, r.code) : r
    ids.push(r.data.id)
  }
  await withUserDb(ctx.userId, tx => recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'ai_segments_saved', details: { count: ids.length } }))
  return ok({ ids })
}
