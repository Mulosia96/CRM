import 'server-only'
import { and, asc, eq, isNull, type SQL } from 'drizzle-orm'
import JSZip from 'jszip'
import { withUserDb, type Tx } from '@/db/client'
import {
  accountOccasions,
  campaigns,
  companies,
  consents,
  contactCompanies,
  contacts,
  customFieldDefs,
  emailMessages,
  entityTags,
  eventPeople,
  events as eventsTable,
  listSubscriptions,
  loyaltyCards,
  loyaltyLedger,
  loyaltyRewards,
  mailingLists,
  orderLines,
  orders,
  segments,
  tags,
  timelineEvents,
} from '@/db/schema'
import { recordAudit } from '@/features/audit/record'
import { listCustomFields } from '@/features/custom-fields/service'
import { requirePermission } from '@/features/members/permissions'
import { FilterError } from '@/features/segments/compile'
import { listWhere } from '@/features/segments/list-filter'
import type { FilterGroup, ObjectType } from '@/features/segments/types'
import { tagsForEntities } from '@/features/tags/service'
import { companyTextMatch } from '@/features/companies/service'
import { contactTextMatch } from '@/features/contacts/service'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { formatDate, formatPhone, personName, SOURCE_LABEL } from '@/lib/format'
import type { ServiceCtx } from '@/lib/service-ctx'
import { toCsv } from './csv'
import { toXlsx } from './xlsx'

export type ExportFile = { bytes: Uint8Array; filename: string; contentType: string }

type Row = Record<string, unknown> & { id: string; address: Record<string, string>; custom: Record<string, unknown> }
type Column = { key: string; label: string; value: (r: Row, tagNames: string) => string }

const CONTACT_COLUMNS: Column[] = [
  { key: 'name', label: 'Nome', value: r => personName(r as never) },
  { key: 'email', label: 'Email', value: r => String(r.email ?? '') },
  { key: 'phone', label: 'Telefono', value: r => formatPhone((r.phone as string) ?? null) },
  { key: 'street', label: 'Indirizzo', value: r => r.address.street ?? '' },
  { key: 'city', label: 'Città', value: r => r.address.city ?? '' },
  { key: 'zip', label: 'CAP', value: r => r.address.zip ?? '' },
  { key: 'province', label: 'Provincia', value: r => r.address.province ?? '' },
  { key: 'birthDate', label: 'Data di nascita', value: r => formatDate((r.birthDate as string) ?? null) },
  { key: 'notes', label: 'Note', value: r => String(r.notes ?? '') },
  { key: 'source', label: 'Origine', value: r => SOURCE_LABEL[String(r.source)] ?? String(r.source ?? '') },
  { key: 'createdAt', label: 'Creato il', value: r => formatDate(r.createdAt as Date) },
  { key: 'tags', label: 'Etichette', value: (_, t) => t },
]

const COMPANY_COLUMNS: Column[] = [
  { key: 'name', label: 'Ragione sociale', value: r => String(r.name ?? '') },
  { key: 'vatNumber', label: 'Partita IVA', value: r => String(r.vatNumber ?? '') },
  { key: 'taxCode', label: 'Codice fiscale', value: r => String(r.taxCode ?? '') },
  { key: 'email', label: 'Email', value: r => String(r.email ?? '') },
  { key: 'phone', label: 'Telefono', value: r => formatPhone((r.phone as string) ?? null) },
  { key: 'website', label: 'Sito web', value: r => String(r.website ?? '') },
  { key: 'industry', label: 'Settore', value: r => String(r.industry ?? '') },
  { key: 'annualRevenue', label: 'Fatturato annuo (€)', value: r => (r.annualRevenueCents == null ? '' : String(Number(r.annualRevenueCents) / 100)) },
  { key: 'street', label: 'Indirizzo', value: r => r.address.street ?? '' },
  { key: 'city', label: 'Città', value: r => r.address.city ?? '' },
  { key: 'zip', label: 'CAP', value: r => r.address.zip ?? '' },
  { key: 'province', label: 'Provincia', value: r => r.address.province ?? '' },
  { key: 'notes', label: 'Note', value: r => String(r.notes ?? '') },
  { key: 'createdAt', label: 'Creata il', value: r => formatDate(r.createdAt as Date) },
  { key: 'tags', label: 'Etichette', value: (_, t) => t },
]

function customValue(v: unknown, type: string): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'boolean') return v ? 'Sì' : 'No'
  if (type === 'date') return formatDate(String(v))
  if (type === 'number') return String(v).replace('.', ',')
  return String(v)
}

const PAGE = 5000

async function allRows(tx: Tx, accountId: string, object: ObjectType, where?: SQL, q?: string): Promise<Row[]> {
  const table = object === 'contact' ? contacts : companies
  const text = q ? (object === 'contact' ? contactTextMatch(q) : companyTextMatch(q)) : undefined
  const out: Row[] = []
  for (let offset = 0; ; offset += PAGE) {
    const batch = (await tx
      .select()
      .from(table)
      .where(and(eq(table.accountId, accountId), isNull(table.deletedAt), where, text))
      .orderBy(asc(table.createdAt), asc(table.id))
      .limit(PAGE)
      .offset(offset)) as unknown as Row[]
    out.push(...batch)
    if (batch.length < PAGE) return out
  }
}

function today(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date())
}

export type ExportRequest = {
  object: ObjectType
  format: 'csv' | 'xlsx'
  filter?: FilterGroup | null
  segmentId?: string | null
  q?: string
  /** Keys of the columns to export, in order; all of them when omitted. */
  columns?: string[]
}

/** Exports a list (with its filter, segment, search and visible columns). Owner only; written to the audit log. */
export async function exportListFor(ctx: ServiceCtx, req: ExportRequest): Promise<ActionResult<ExportFile>> {
  const denied = requirePermission(ctx, 'contacts', 'export') ?? (req.segmentId ? requirePermission(ctx, 'segments', 'export') : null)
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const { where, error } = await listWhere(tx, ctx.accountId, req.object, req.filter ?? null, req.segmentId ?? null, ctx.role)
    if (error) return fail(`Il filtro non è valido: ${error}`, 'invalid')
    const defs = await listCustomFields(tx, ctx.accountId, req.object)
    const base = req.object === 'contact' ? CONTACT_COLUMNS : COMPANY_COLUMNS
    const available: Column[] = [
      ...base,
      ...defs.map(d => ({ key: `custom.${d.key}`, label: d.label, value: (r: Row) => customValue(r.custom[d.key], d.type) })),
    ]
    const chosen = req.columns?.length ? req.columns.map(k => available.find(c => c.key === k)).filter((c): c is Column => !!c) : available
    if (chosen.length === 0) return fail('Scegli almeno una colonna', 'invalid')

    const rows = await allRows(tx, ctx.accountId, req.object, where, req.q)
    const tagMap = await tagsForEntities(
      tx,
      ctx.accountId,
      req.object,
      rows.map(r => r.id),
    )
    const table = rows.map(r => {
      const tagNames = (tagMap[r.id] ?? []).map(t => t.name).join(', ')
      return chosen.map(c => c.value(r, tagNames))
    })
    const headers = chosen.map(c => c.label)
    const name = `${req.object === 'contact' ? 'contatti' : 'aziende'}-${today()}`
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'export',
      details: { object: req.object, format: req.format, rows: rows.length, filtered: !!where },
    })
    if (req.format === 'xlsx') {
      return ok({
        bytes: await toXlsx(headers, table, req.object === 'contact' ? 'Contatti' : 'Aziende'),
        filename: `${name}.xlsx`,
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
    }
    return ok({ bytes: new TextEncoder().encode(toCsv(headers, table)), filename: `${name}.csv`, contentType: 'text/csv; charset=utf-8' })
  })
}

const README = `Esportazione completa dei dati dal CRM

Ogni file .csv si apre con Excel (separatore ";", codifica UTF-8).

- persone.csv: tutte le persone, comprese quelle nel cestino (colonna "Nel cestino dal")
- aziende.csv: tutte le aziende
- collegamenti-persone-aziende.csv: quale persona lavora per quale azienda
- etichette.csv: le etichette
- etichette-assegnate.csv: a chi è assegnata ogni etichetta
- campi-personalizzati.csv: i campi personalizzati e il loro tipo
- cronologia.csv: note ed eventi registrati sulle schede
- segmenti.csv: i segmenti con la loro definizione
- consensi.csv: lo storico dei consensi privacy (dato o revocato, quando, come, con quale testo)
- ordini.csv: gli ordini (importi in euro)
- righe-ordini.csv: i prodotti di ogni ordine
- punti.csv: tutti i movimenti della raccolta punti (il saldo di una persona è la somma)
- tessere.csv: chi è iscritto alla raccolta punti, da quando, e il compleanno
- premi.csv: i premi della raccolta punti
- mailing-list.csv: le mailing list
- iscrizioni.csv: chi è iscritto a quale lista, con lo stato e le date
- campagne.csv: le campagne email, con il loro stato
- email-inviate.csv: ogni email partita, a chi e con quale esito (aperta, cliccata, rimbalzata…)
- eventi.csv: gli eventi e le promozioni
- partecipanti-eventi.csv: chi partecipa a quale evento (invitato, iscritto, presente)
- ricorrenze.csv: le date dell’attività da ricordare ogni anno

I valori dei campi personalizzati sono nella colonna "Campi personalizzati" in formato JSON.
`

/** Cents as a plain amount for spreadsheets: 1250 → "12,50". */
function euros(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',')
}

function iso(d: unknown): string {
  return d instanceof Date ? d.toISOString() : d ? String(d) : ''
}

/** Zip with every table of the account, so the customer can take their data away (design §5.5). */
export async function buildAccountExportFor(ctx: ServiceCtx): Promise<ActionResult<ExportFile>> {
  const denied = requirePermission(ctx, 'settings', 'export')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const a = ctx.accountId
    const zip = new JSZip()
    const people = await tx.select().from(contacts).where(eq(contacts.accountId, a)).orderBy(asc(contacts.createdAt))
    zip.file(
      'persone.csv',
      toCsv(
        [
          'ID',
          'Nome',
          'Cognome',
          'Email',
          'Telefono',
          'Data di nascita',
          'Indirizzo',
          'Città',
          'CAP',
          'Provincia',
          'Note',
          'Origine',
          'Campi personalizzati',
          'Creato il',
          'Nel cestino dal',
        ],
        people.map(p => [
          p.id,
          p.firstName ?? '',
          p.lastName ?? '',
          p.email ?? '',
          p.phone ?? '',
          p.birthDate ?? '',
          p.address.street ?? '',
          p.address.city ?? '',
          p.address.zip ?? '',
          p.address.province ?? '',
          p.notes ?? '',
          p.source,
          JSON.stringify(p.custom),
          iso(p.createdAt),
          iso(p.deletedAt),
        ]),
      ),
    )
    const orgs = await tx.select().from(companies).where(eq(companies.accountId, a)).orderBy(asc(companies.createdAt))
    zip.file(
      'aziende.csv',
      toCsv(
        [
          'ID',
          'Ragione sociale',
          'Partita IVA',
          'Codice fiscale',
          'Email',
          'Telefono',
          'Sito web',
          'Settore',
          'Fatturato annuo (€)',
          'Indirizzo',
          'Città',
          'CAP',
          'Provincia',
          'Note',
          'Campi personalizzati',
          'Creata il',
          'Nel cestino dal',
        ],
        orgs.map(o => [
          o.id,
          o.name,
          o.vatNumber ?? '',
          o.taxCode ?? '',
          o.email ?? '',
          o.phone ?? '',
          o.website ?? '',
          o.industry ?? '',
          o.annualRevenueCents === null ? '' : String(o.annualRevenueCents / 100),
          o.address.street ?? '',
          o.address.city ?? '',
          o.address.zip ?? '',
          o.address.province ?? '',
          o.notes ?? '',
          JSON.stringify(o.custom),
          iso(o.createdAt),
          iso(o.deletedAt),
        ]),
      ),
    )
    const links = await tx.select().from(contactCompanies).where(eq(contactCompanies.accountId, a))
    zip.file(
      'collegamenti-persone-aziende.csv',
      toCsv(
        ['ID persona', 'ID azienda', 'Ruolo', 'Principale'],
        links.map(l => [l.contactId, l.companyId, l.role ?? '', l.isPrimary ? 'sì' : 'no']),
      ),
    )
    const tagRows = await tx.select().from(tags).where(eq(tags.accountId, a))
    zip.file(
      'etichette.csv',
      toCsv(
        ['ID', 'Nome', 'Colore'],
        tagRows.map(t => [t.id, t.name, t.color]),
      ),
    )
    const assigned = await tx.select().from(entityTags).where(eq(entityTags.accountId, a))
    zip.file(
      'etichette-assegnate.csv',
      toCsv(
        ['ID etichetta', 'Tipo', 'ID scheda'],
        assigned.map(t => [t.tagId, t.entityType === 'contact' ? 'persona' : 'azienda', t.entityId]),
      ),
    )
    const fields = await tx.select().from(customFieldDefs).where(eq(customFieldDefs.accountId, a))
    zip.file(
      'campi-personalizzati.csv',
      toCsv(
        ['Per', 'Chiave', 'Nome', 'Tipo', 'Opzioni'],
        fields.map(f => [f.objectType, f.key, f.label, f.type, f.options.join(', ')]),
      ),
    )
    const events = await tx.select().from(timelineEvents).where(eq(timelineEvents.accountId, a)).orderBy(asc(timelineEvents.occurredAt))
    zip.file(
      'cronologia.csv',
      toCsv(
        ['Tipo scheda', 'ID scheda', 'Evento', 'Quando', 'Dettagli'],
        events.map(e => [e.entityType, e.entityId, e.kind, iso(e.occurredAt), JSON.stringify(e.data)]),
      ),
    )
    const segs = await tx.select().from(segments).where(eq(segments.accountId, a))
    zip.file(
      'segmenti.csv',
      toCsv(
        ['ID', 'Nome', 'Per', 'Tipo', 'Definizione'],
        segs.map(s => [s.id, s.name, s.objectType, s.kind, JSON.stringify(s.definition)]),
      ),
    )
    const consentRows = await tx.select().from(consents).where(eq(consents.accountId, a)).orderBy(asc(consents.recordedAt))
    zip.file(
      'consensi.csv',
      toCsv(
        ['ID persona', 'Scopo', 'Stato', 'Come', 'Testo dell’informativa', 'Quando'],
        consentRows.map(c => [c.contactId, c.purpose, c.status, c.source, c.noticeText, iso(c.recordedAt)]),
      ),
    )
    const orderRows = await tx.select().from(orders).where(eq(orders.accountId, a)).orderBy(asc(orders.orderedAt))
    zip.file(
      'ordini.csv',
      toCsv(
        [
          'ID',
          'ID persona',
          'ID azienda',
          'Numero nel sito',
          'Canale',
          'Stato',
          'Totale',
          'Pagato',
          'Punti previsti',
          'Ordinato il',
          'Completato il',
          'Annullato il',
          'Note',
        ],
        orderRows.map(o => [
          o.id,
          o.contactId ?? '',
          o.companyId ?? '',
          o.externalId ?? '',
          o.channel,
          o.status,
          euros(o.totalCents),
          euros(o.paidCents),
          String(o.pointsExpected),
          iso(o.orderedAt),
          iso(o.completedAt),
          iso(o.cancelledAt),
          o.notes ?? '',
        ]),
      ),
    )
    const lineRows = await tx.select().from(orderLines).where(eq(orderLines.accountId, a)).orderBy(asc(orderLines.orderId), asc(orderLines.position))
    zip.file(
      'righe-ordini.csv',
      toCsv(
        ['ID ordine', 'Prodotto', 'Quantità', 'Prezzo unitario', 'Omaggio'],
        lineRows.map(l => [l.orderId, l.name, String(l.quantity), euros(l.unitPriceCents), l.isReward ? 'sì' : 'no']),
      ),
    )
    const ledgerRows = await tx.select().from(loyaltyLedger).where(eq(loyaltyLedger.accountId, a)).orderBy(asc(loyaltyLedger.createdAt))
    zip.file(
      'punti.csv',
      toCsv(
        ['ID persona', 'Punti', 'Tipo', 'Nota', 'ID ordine', 'ID premio', 'Quando'],
        ledgerRows.map(m => [m.contactId, String(m.delta), m.kind, m.note ?? '', m.orderId ?? '', m.rewardId ?? '', iso(m.createdAt)]),
      ),
    )
    const cards = await tx.select().from(loyaltyCards).where(eq(loyaltyCards.accountId, a))
    zip.file(
      'tessere.csv',
      toCsv(
        ['ID persona', 'Iscritto il', 'Iscritto da', 'Giorno del compleanno', 'Mese del compleanno', 'Regalo usato nell’anno'],
        cards.map(c => [
          c.contactId,
          iso(c.enrolledAt),
          c.enrolledVia,
          c.birthdayDay ? String(c.birthdayDay) : '',
          c.birthdayMonth ? String(c.birthdayMonth) : '',
          c.birthdayUsedYear ? String(c.birthdayUsedYear) : '',
        ]),
      ),
    )
    const rewards = await tx.select().from(loyaltyRewards).where(eq(loyaltyRewards.accountId, a)).orderBy(asc(loyaltyRewards.position))
    zip.file(
      'premi.csv',
      toCsv(
        ['ID', 'Nome', 'Punti', 'Attivo'],
        rewards.map(r => [r.id, r.name, String(r.cost), r.active ? 'sì' : 'no']),
      ),
    )
    const lists = await tx.select().from(mailingLists).where(eq(mailingLists.accountId, a)).orderBy(asc(mailingLists.createdAt))
    zip.file(
      'mailing-list.csv',
      toCsv(
        ['ID', 'Nome', 'Descrizione', 'ID segmento collegato'],
        lists.map(l => [l.id, l.name, l.description ?? '', l.segmentId ?? '']),
      ),
    )
    const subs = await tx.select().from(listSubscriptions).where(eq(listSubscriptions.accountId, a)).orderBy(asc(listSubscriptions.createdAt))
    zip.file(
      'iscrizioni.csv',
      toCsv(
        ['ID lista', 'ID persona', 'Stato', 'Origine', 'Iscritto il', 'Disiscritto il'],
        subs.map(s => [s.listId, s.contactId, s.status, s.source, iso(s.subscribedAt), iso(s.unsubscribedAt)]),
      ),
    )
    const camps = await tx.select().from(campaigns).where(eq(campaigns.accountId, a)).orderBy(asc(campaigns.createdAt))
    zip.file(
      'campagne.csv',
      toCsv(
        ['ID', 'Nome', 'Oggetto', 'Stato', 'ID evento', 'Programmata per', 'Inviata il'],
        camps.map(c => [c.id, c.name, c.subject, c.status, c.eventId ?? '', iso(c.scheduledAt), iso(c.sentAt)]),
      ),
    )
    const sent = await tx.select().from(emailMessages).where(eq(emailMessages.accountId, a)).orderBy(asc(emailMessages.queuedAt))
    zip.file(
      'email-inviate.csv',
      toCsv(
        ['ID campagna', 'ID persona', 'Email', 'Tipo', 'Oggetto', 'Esito', 'Inviata il', 'Aperta il', 'Primo clic il', 'Clic'],
        sent.map(m => [
          m.campaignId ?? '',
          m.contactId ?? '',
          m.toEmail,
          m.kind,
          m.subject,
          m.status,
          iso(m.sentAt),
          iso(m.openedAt),
          iso(m.firstClickAt),
          String(m.clicks),
        ]),
      ),
    )
    const evs = await tx.select().from(eventsTable).where(eq(eventsTable.accountId, a)).orderBy(asc(eventsTable.startsOn))
    zip.file(
      'eventi.csv',
      toCsv(
        ['ID', 'Nome', 'Tipo', 'Inizio', 'Fine', 'Luogo', 'Note'],
        evs.map(e => [e.id, e.name, e.type, e.startsOn, e.endsOn, e.place ?? '', e.notes ?? '']),
      ),
    )
    const participants = await tx.select().from(eventPeople).where(eq(eventPeople.accountId, a))
    zip.file(
      'partecipanti-eventi.csv',
      toCsv(
        ['ID evento', 'ID persona', 'Stato'],
        participants.map(p => [p.eventId, p.contactId, p.status]),
      ),
    )
    const occasions = await tx.select().from(accountOccasions).where(eq(accountOccasions.accountId, a))
    zip.file(
      'ricorrenze.csv',
      toCsv(
        ['Nome', 'Giorno', 'Mese'],
        occasions.map(o => [o.name, String(o.day), String(o.month)]),
      ),
    )
    zip.file('LEGGIMI.txt', README)

    await recordAudit(tx, { accountId: a, actorUserId: ctx.userId, action: 'account_export', details: { people: people.length, companies: orgs.length } })
    const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
    return ok({ bytes, filename: `crm-dati-completi-${today()}.zip`, contentType: 'application/zip' })
  })
}

export { FilterError }
