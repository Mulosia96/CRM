import { parseVat } from '@/lib/vat'
import 'server-only'
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb } from '@/db/client'
import { companies, contacts, importUploads, type Address } from '@/db/schema'
import { recordAudit } from '@/features/audit/record'
import { runBulkOperation } from '@/features/bulk-ops/run'
import { createCompanyFor, linkContactCompanyFor } from '@/features/companies/service'
import { createContactFor } from '@/features/contacts/service'
import type { ContactInput } from '@/features/contacts/schema'
import { suggestColumnMapping, type Mapping } from '@/features/import/mapping'
import type { UploadInfo } from '@/features/import/service'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { provinceCode } from '@/lib/italy'
import { normalizeEmail, normalizePhone } from '@/lib/normalize'
import type { ServiceCtx } from '@/lib/service-ctx'
import type { AiImage } from '../provider'
import { creditsFor } from '../credits'
import { runAiTask } from '../run'

// Dati in massa e biglietti da visita (plan tappa 9, Task 6). The AI proposes; the import preview, the before/after
// table and the new-contact form show it; only the user's click saves, with the user's permissions and limits.

// ——— Sistema un elenco ———

export const TIDY_MAX_LINES = 500
export const TIDY_MAX_CHARS = 60_000
const TIDY_HEADERS = ['Nome', 'Cognome', 'Email', 'Telefono', 'Azienda', 'Indirizzo', 'Città', 'CAP', 'Provincia', 'Note']
const TIDY_MAPPING: Mapping = {
  Nome: 'first_name',
  Cognome: 'last_name',
  Email: 'email',
  Telefono: 'phone',
  Azienda: 'company_name',
  Indirizzo: 'address.street',
  Città: 'address.city',
  CAP: 'address.zip',
  Provincia: 'address.province',
  Note: 'notes',
}

const TIDY_SYSTEM = `Sei l'assistente di un CRM italiano. Ricevi un elenco disordinato di persone (copiato da WhatsApp, Excel, un foglio scritto a mano, una firma email) e lo trasformi in contatti ordinati.

Per ogni persona dell'elenco restituisci un elemento in people con: first_name, last_name, email, phone, company, street, city, zip, province (sigla di due lettere), notes. Usa una stringa vuota per quello che non c'è.

Regole:
- Una persona per elemento, nello stesso ordine dell'elenco. Non unire persone diverse e non inventarne.
- Non inventare dati: niente email, telefoni o indirizzi che non sono scritti. Puoi ricavare solo la provincia da una città italiana nota o da un CAP.
- Nomi e cognomi con la maiuscola iniziale. Telefono come scritto, senza spazi superflui.
- In notes metti solo le informazioni utili che non hanno un campo (per esempio "vuole il catalogo"), in breve.
- Ignora righe che non sono persone (titoli, saluti, date dei messaggi).`

const personSchema = z.object({
  first_name: z.string(),
  last_name: z.string(),
  email: z.string(),
  phone: z.string(),
  company: z.string(),
  street: z.string(),
  city: z.string(),
  zip: z.string(),
  province: z.string(),
  notes: z.string(),
})
const tidySchema = z.object({ people: z.array(personSchema) })
type Person = z.infer<typeof personSchema>

const EMPTY: Person = { first_name: '', last_name: '', email: '', phone: '', company: '', street: '', city: '', zip: '', province: '', notes: '' }

/** The fake AI: one person per line, "Nome Cognome, email, telefono" in any order. */
function fakeTidy(input: string): z.infer<typeof tidySchema> {
  const text = input.slice(input.indexOf('ELENCO:') + 7)
  const people: Person[] = []
  for (const line of text.split('\n').map(l => l.trim()).filter(Boolean)) {
    const parts = line.split(/[,;\t]| - /).map(p => p.trim()).filter(Boolean)
    const p: Person = { ...EMPTY }
    for (const part of parts) {
      if (/@/.test(part)) p.email = part
      else if (/^[+\d][\d\s./-]{5,}$/.test(part)) p.phone = part
      else if (!p.first_name) {
        const [first, ...rest] = part.split(/\s+/)
        p.first_name = first
        p.last_name = rest.join(' ')
      } else p.notes = p.notes ? `${p.notes}; ${part}` : part
    }
    if (p.first_name || p.email || p.phone) people.push(p)
  }
  return { people }
}

const cell = (s: string, max = 200) => s.replace(/\s+/g, ' ').trim().slice(0, max)

/**
 * The tidy list becomes an import file of the account: the import preview of tappa 1 shows it with its checks
 * (duplicates, plan limit), and the import is one operation that can be undone for 30 days.
 */
export async function tidyListFor(ctx: ServiceCtx, text: string): Promise<ActionResult<UploadInfo>> {
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  const clean = text.replace(/\r/g, '').trim()
  if (!clean) return fail('Incolla l’elenco da sistemare', 'invalid')
  if (clean.length > TIDY_MAX_CHARS) return fail('L’elenco è troppo lungo: dividilo in più parti', 'invalid')
  const lines = clean.split('\n').filter(l => l.trim()).length
  if (lines > TIDY_MAX_LINES) return fail(`Al massimo ${TIDY_MAX_LINES} righe alla volta: dividi l’elenco in più parti`, 'invalid')
  const r = await runAiTask(ctx, {
    task: 'tidy',
    credits: creditsFor('tidy', lines),
    proposesChanges: true,
    request: { system: TIDY_SYSTEM, input: `ELENCO:\n${clean}`, schema: tidySchema, maxTokens: 32000, fake: fakeTidy },
    check: a => (a.people.length === 0 ? 'Nell’elenco non ho trovato persone: controlla quello che hai incollato.' : a.people.length > lines * 3 ? 'L’assistente ha trovato più persone di quante righe ci sono: prova di nuovo.' : null),
  })
  if (!r.ok) return r
  const rows = r.data.people.map(p => [
    cell(p.first_name, 100),
    cell(p.last_name, 100),
    cell(p.email, 254),
    cell(p.phone, 40),
    cell(p.company),
    cell(p.street),
    cell(p.city, 100),
    cell(p.zip, 10),
    cell(p.province, 40),
    cell(p.notes, 1000),
  ])
  return withUserDb(ctx.userId, async tx => {
    const [row] = await tx
      .insert(importUploads)
      .values({ accountId: ctx.accountId, createdBy: ctx.userId, fileName: 'elenco sistemato dall’assistente', kind: 'contact', headers: TIDY_HEADERS, rows })
      .returning({ id: importUploads.id })
    const mapping = { ...suggestColumnMapping(TIDY_HEADERS, [], 'contact'), ...TIDY_MAPPING }
    return ok({ uploadId: row.id, kind: 'contact' as const, headers: TIDY_HEADERS, sample: rows.slice(0, 5), rowCount: rows.length, mapping })
  })
}

// ——— Completa e uniforma ———

export const FILL_MAX = 200
export const FILL_FIELDS = ['firstName', 'lastName', 'phone', 'street', 'city', 'zip', 'province'] as const
export type FillField = (typeof FILL_FIELDS)[number]
export const FILL_LABEL: Record<FillField, string> = {
  firstName: 'Nome',
  lastName: 'Cognome',
  phone: 'Telefono',
  street: 'Indirizzo',
  city: 'Città',
  zip: 'CAP',
  province: 'Provincia',
}

const FILL_SYSTEM = `Sei l'assistente di un CRM italiano. Ricevi alcuni contatti e proponi solo le correzioni sicure per renderli ordinati e uniformi.

Puoi proporre:
- nomi e cognomi con la maiuscola giusta ("mario ROSSI" → "Mario", "Rossi"); se nome e cognome sono tutti nel nome, dividili;
- città con la maiuscola giusta;
- la provincia (sigla di due lettere) quando manca e si ricava con certezza dalla città italiana o dal CAP;
- il CAP solo se la città ha un solo CAP;
- il telefono nel formato internazionale (+39...), solo se è un numero italiano scritto in modo diverso.

Regole:
- Non inventare dati che non si ricavano da quelli presenti: niente email, telefoni o indirizzi nuovi.
- Per ogni contatto con correzioni restituisci un elemento in changes con id (copiato esattamente), i campi cambiati (stringa vuota per quelli che non cambiano) e in reason una frase breve sul perché.
- Se un contatto va già bene, non metterlo.`

const fillSchema = z.object({
  changes: z.array(
    z.object({
      id: z.string(),
      firstName: z.string(),
      lastName: z.string(),
      phone: z.string(),
      street: z.string(),
      city: z.string(),
      zip: z.string(),
      province: z.string(),
      reason: z.string(),
    }),
  ),
})

type ContactRow = { id: string; firstName: string | null; lastName: string | null; phone: string | null; address: Address }
const current = (c: ContactRow): Record<FillField, string> => ({
  firstName: c.firstName ?? '',
  lastName: c.lastName ?? '',
  phone: c.phone ?? '',
  street: c.address.street ?? '',
  city: c.address.city ?? '',
  zip: c.address.zip ?? '',
  province: c.address.province ?? '',
})

const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())

function fakeFill(input: string): z.infer<typeof fillSchema> {
  const rows = JSON.parse(input.slice(input.indexOf('CONTATTI:') + 9)) as ({ id: string } & Record<FillField, string>)[]
  return {
    changes: rows
      .map(r => ({
        id: r.id,
        firstName: r.firstName && titleCase(r.firstName) !== r.firstName ? titleCase(r.firstName) : '',
        lastName: r.lastName && titleCase(r.lastName) !== r.lastName ? titleCase(r.lastName) : '',
        phone: '',
        street: '',
        city: r.city && titleCase(r.city) !== r.city ? titleCase(r.city) : '',
        zip: '',
        province: !r.province && r.city.toLowerCase() === 'milano' ? 'MI' : '',
        reason: 'Maiuscole e provincia',
      }))
      .filter(c => c.firstName || c.lastName || c.city || c.province),
  }
}

export type FillProposal = { id: string; name: string; reason: string; changes: { field: FillField; before: string; after: string }[] }

/** Checks one proposed value; null when it is not acceptable. */
export function checkFillValue(field: FillField, value: string): string | null {
  const v = value.trim()
  if (!v || v.length > 200) return null
  if (field === 'phone') return normalizePhone(v)
  if (field === 'province') return provinceCode(v)
  if (field === 'zip') return /^\d{5}$/.test(v) ? v : null
  return v
}

const nameOf = (c: ContactRow) => [c.firstName, c.lastName].filter(Boolean).join(' ') || 'Contatto senza nome'

async function loadContacts(ctx: ServiceCtx, ids: string[]) {
  return withUserDb(ctx.userId, tx =>
    tx
      .select({ id: contacts.id, firstName: contacts.firstName, lastName: contacts.lastName, phone: contacts.phone, address: contacts.address })
      .from(contacts)
      .where(and(eq(contacts.accountId, ctx.accountId), inArray(contacts.id, ids), isNull(contacts.deletedAt)))
      .orderBy(asc(contacts.id)),
  )
}

/** Only names, phone and address of the chosen contacts go to the AI: never email, notes or anything else. */
export async function proposeFillFor(ctx: ServiceCtx, ids: string[]): Promise<ActionResult<FillProposal[]>> {
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  const unique = [...new Set(ids)].filter(id => /^[0-9a-f-]{36}$/i.test(id))
  if (unique.length === 0) return fail('Scegli i contatti da sistemare', 'invalid')
  if (unique.length > FILL_MAX) return fail(`Al massimo ${FILL_MAX} contatti alla volta`, 'invalid')
  const rows = await loadContacts(ctx, unique)
  if (rows.length === 0) return fail('Contatti non trovati', 'not_found')
  const byId = new Map(rows.map(r => [r.id, r]))
  const out: FillProposal[] = []
  const r = await runAiTask(ctx, {
    task: 'fill',
    credits: creditsFor('fill', rows.length),
    proposesChanges: true,
    request: {
      system: FILL_SYSTEM,
      input: `CONTATTI:${JSON.stringify(rows.map(c => ({ id: c.id, ...current(c) })))}`,
      schema: fillSchema,
      maxTokens: 32000,
      fake: fakeFill,
    },
    check(a) {
      for (const p of a.changes) {
        const c = byId.get(p.id)
        if (!c) continue // an id the AI made up, or of another contact: ignored
        const before = current(c)
        const changes: FillProposal['changes'] = []
        for (const field of FILL_FIELDS) {
          const after = p[field] ? checkFillValue(field, p[field]) : null
          if (after && after !== before[field]) changes.push({ field, before: before[field], after })
        }
        if (changes.length) out.push({ id: c.id, name: nameOf(c), reason: p.reason.slice(0, 200), changes })
      }
      return null
    },
  })
  return r.ok ? ok(out) : r
}

const applyInput = z
  .array(z.object({ id: z.string().uuid(), values: z.partialRecord(z.enum(FILL_FIELDS), z.string()) }))
  .min(1)
  .max(FILL_MAX)

/** Saves the changes ticked in the preview as one operation, undoable for 30 days from the bin page. */
export async function applyFillFor(ctx: ServiceCtx, raw: unknown): Promise<ActionResult<{ operationId: string; updated: number }>> {
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  const p = applyInput.safeParse(raw)
  if (!p.success) return fail('Niente da salvare', 'invalid')
  for (const item of p.data)
    for (const [field, value] of Object.entries(item.values))
      if (!checkFillValue(field as FillField, value)) return fail(`Valore non valido per ${FILL_LABEL[field as FillField]}`, 'invalid')
  const wanted = new Map(p.data.map(i => [i.id, i.values]))
  return withUserDb(ctx.userId, async tx => {
    const rows = await tx
      .select()
      .from(contacts)
      .where(and(eq(contacts.accountId, ctx.accountId), inArray(contacts.id, [...wanted.keys()]), isNull(contacts.deletedAt)))
      .orderBy(asc(contacts.id))
    if (rows.length === 0) return fail('Contatti non trovati', 'not_found')
    const { operationId } = await runBulkOperation(tx, ctx, 'ai_edit', `Sistemati dall’assistente ${rows.length} contatti`, async rec => {
      for (const row of rows) {
        const v = wanted.get(row.id)!
        const address: Address = { ...row.address }
        for (const k of ['street', 'city', 'zip', 'province'] as const) if (v[k]) address[k] = checkFillValue(k, v[k])!
        const [after] = await tx
          .update(contacts)
          .set({
            ...(v.firstName && { firstName: v.firstName.trim() }),
            ...(v.lastName && { lastName: v.lastName.trim() }),
            ...(v.phone && { phone: checkFillValue('phone', v.phone)! }),
            address,
            updatedAt: new Date(),
          })
          .where(eq(contacts.id, row.id))
          .returning()
        rec.updated('contact', row.id, row, after)
      }
    })
    await recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'ai_changes_saved', details: { kind: 'fill', count: rows.length } })
    return ok({ operationId, updated: rows.length })
  })
}

// ——— Biglietto da visita ———

export const CARD_MAX_BYTES = 5 * 1024 * 1024
const CARD_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const

const CARD_SYSTEM = `Sei l'assistente di un CRM italiano. Leggi la foto di un biglietto da visita e restituisci i dati della persona: first_name, last_name, email, phone, company, job_title, street, city, zip, province (sigla di due lettere), website, notes. Stringa vuota per quello che non c'è.

Regole:
- Scrivi solo quello che si legge sul biglietto. Non inventare.
- Se ci sono più telefoni, in phone il cellulare e gli altri in notes.
- Se la foto non è un biglietto da visita, lascia tutto vuoto.`

const cardSchema = z.object({
  first_name: z.string(),
  last_name: z.string(),
  email: z.string(),
  phone: z.string(),
  company: z.string(),
  /** Partita IVA of the company, when printed on the card. */
  vat: z.string(),
  job_title: z.string(),
  street: z.string(),
  city: z.string(),
  zip: z.string(),
  province: z.string(),
  website: z.string(),
  notes: z.string(),
})
export type CardData = z.infer<typeof cardSchema>

function fakeCard(input: string): CardData {
  if (input.includes('[[vuoto]]')) return { ...EMPTY, vat: '', job_title: '', website: '' }
  return {
    first_name: 'Laura',
    last_name: 'Bianchi',
    email: 'laura.bianchi@example.com',
    phone: '345 123 4567',
    company: 'Bianchi Arredamenti',
    vat: '01234567897',
    job_title: 'Titolare',
    street: 'Via Roma 1',
    city: 'Reggio Calabria',
    zip: '89100',
    province: 'RC',
    website: 'https://example.com',
    notes: '',
  }
}

/** The photo is read and thrown away: it is never saved. */
export async function readCardFor(ctx: ServiceCtx, file: { type: string; bytes: Uint8Array; hint?: string }): Promise<ActionResult<CardData>> {
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  if (!(CARD_TYPES as readonly string[]).includes(file.type)) return fail('Usa una foto JPEG, PNG o WebP', 'invalid')
  if (file.bytes.byteLength === 0) return fail('Scegli una foto', 'invalid')
  if (file.bytes.byteLength > CARD_MAX_BYTES) return fail('La foto è troppo grande: al massimo 5 MB', 'invalid')
  const image: AiImage = { mediaType: file.type as AiImage['mediaType'], data: Buffer.from(file.bytes).toString('base64') }
  const r = await runAiTask(ctx, {
    task: 'card',
    credits: creditsFor('card'),
    proposesChanges: true,
    request: { system: CARD_SYSTEM, input: `Leggi questo biglietto da visita.${file.hint ?? ''}`, images: [image], schema: cardSchema, maxTokens: 4000, fake: fakeCard },
    check: a => (a.first_name || a.last_name || a.email || a.phone || a.company ? null : 'Non riesco a leggere un biglietto da visita in questa foto: prova con una foto più nitida.'),
  })
  if (!r.ok) return r
  const c = r.data
  return ok({
    ...c,
    email: normalizeEmail(c.email) ?? c.email.trim(),
    phone: normalizePhone(c.phone) ?? c.phone.trim(),
    province: provinceCode(c.province) ?? c.province.trim(),
    website: /^https?:\/\//.test(c.website) || !c.website ? c.website : `https://${c.website}`,
  })
}

/** Saves the person read from a card, and finds or creates their company (the user checked the form first). */
export async function saveCardFor(
  ctx: ServiceCtx,
  input: { contact: ContactInput; company: { name: string; role: string; website: string; vat?: string } | null },
): Promise<ActionResult<{ id: string; companyId: string | null }>> {
  // A new company needs its partita IVA (tappa 10, Task 2): checked before saving anything.
  const name = input.company?.name.trim()
  const [found] = name
    ? await withUserDb(ctx.userId, tx =>
        tx
          .select({ id: companies.id })
          .from(companies)
          .where(and(eq(companies.accountId, ctx.accountId), isNull(companies.deletedAt), sql`lower(${companies.name}) = ${name.toLowerCase()}`))
          .limit(1),
      )
    : []
  const vat = name && !found ? parseVat(input.company!.vat ?? '') : null
  if (vat?.problem) return fail(`Partita IVA dell’azienda: ${vat.problem.charAt(0).toLowerCase()}${vat.problem.slice(1)}. Oppure togli il nome dell’azienda.`, 'invalid')
  const created = await createContactFor(ctx, { ...input.contact, force: true })
  if (!created.ok) return created
  const contactId = created.data.id
  await withUserDb(ctx.userId, tx =>
    tx
      .update(contacts)
      .set({ source: 'ai' })
      .where(and(eq(contacts.accountId, ctx.accountId), eq(contacts.id, contactId))),
  )
  if (!name) return ok({ id: contactId, companyId: null })
  let companyId = found?.id ?? null
  if (!companyId) {
    const website = input.company!.website.trim()
    const c = await createCompanyFor(ctx, { name, vatNumber: vat!.vat, vatCountry: vat!.country, ...(website && /^https:\/\/\S+$/.test(website) ? { website } : {}) })
    if (!c.ok) return ok({ id: contactId, companyId: null })
    companyId = c.data.id
  }
  await linkContactCompanyFor(ctx, contactId, companyId, input.company!.role || null, true)
  return ok({ id: contactId, companyId })
}

/** All the rows of a tidied list, to show the people found before the import. */
export async function tidyRowsFor(ctx: ServiceCtx, uploadId: string): Promise<ActionResult<{ headers: string[]; rows: string[][] }>> {
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  const [u] = await withUserDb(ctx.userId, tx =>
    tx
      .select({ headers: importUploads.headers, rows: importUploads.rows })
      .from(importUploads)
      .where(and(eq(importUploads.accountId, ctx.accountId), eq(importUploads.id, uploadId))),
  )
  return u ? ok(u) : fail('Elenco non trovato', 'not_found')
}
