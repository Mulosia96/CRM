import 'server-only'
import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm'
import { withUserDb, type Tx } from '@/db/client'
import { companies, consents, contactCompanies, contacts, entityTags, importUploads, tags, timelineEvents } from '@/db/schema'
import { DEFAULT_NOTICE } from '@/features/gdpr/consents'
import { recordAudit } from '@/features/audit/record'
import { runBulkOperation, type BulkRecorder } from '@/features/bulk-ops/run'
import { listCustomFields } from '@/features/custom-fields/service'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { personName } from '@/lib/format'
import type { ServiceCtx } from '@/lib/service-ctx'
import { analyzeRows, type Analysis, type CompanyData, type ContactData, type FileDuplicate, type ImportRow, type RowError } from './analyze'
import { suggestColumnMapping, type ImportKind, type Mapping } from './mapping'
import { ImportFileError, parseFile } from './parse'
import { checkLimit, roomFor } from '@/features/billing/limits'
import { requirePermission } from '@/features/members/permissions'
import { addSubscriptions } from '@/features/mailing-lists/service'

export type Strategy = 'skip' | 'update' | 'create'

export type UploadInfo = { uploadId: string; kind: ImportKind; headers: string[]; sample: string[][]; rowCount: number; mapping: Mapping }

export type CrmDuplicate = { row: number; existingId: string; existingLabel: string; matchedOn: 'email' | 'phone' | 'vat_number' | 'name' }

export type Preview = {
  validCount: number
  errorCount: number
  errors: RowError[]
  duplicateCount: number
  duplicates: CrmDuplicate[]
  duplicatesInFile: FileDuplicate[]
  /** Contacts that still fit in the plan (null = no limit): "Puoi importare ancora 312 contatti". */
  room: number | null
}

const SHOWN = 100

export async function createUploadFor(ctx: ServiceCtx, file: { fileName: string; kind: ImportKind; bytes: Uint8Array }): Promise<ActionResult<UploadInfo>> {
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  let parsed
  try {
    parsed = await parseFile(file.fileName, file.bytes)
  } catch (e) {
    if (e instanceof ImportFileError) return fail(e.message, 'invalid')
    throw e
  }
  if (parsed.rows.length === 0) return fail('Il file non contiene righe da importare.', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const defs = await listCustomFields(tx, ctx.accountId, file.kind)
    const [row] = await tx
      .insert(importUploads)
      .values({ accountId: ctx.accountId, createdBy: ctx.userId, fileName: file.fileName, kind: file.kind, headers: parsed.headers, rows: parsed.rows })
      .returning({ id: importUploads.id })
    return ok({
      uploadId: row.id,
      kind: file.kind,
      headers: parsed.headers,
      sample: parsed.rows.slice(0, 5),
      rowCount: parsed.rows.length,
      mapping: suggestColumnMapping(parsed.headers, defs, file.kind),
    })
  })
}

async function loadAnalysis(tx: Tx, ctx: ServiceCtx, uploadId: string, mapping: Mapping) {
  const [upload] = await tx
    .select()
    .from(importUploads)
    .where(and(eq(importUploads.accountId, ctx.accountId), eq(importUploads.id, uploadId)))
  if (!upload) return null
  const defs = await listCustomFields(tx, ctx.accountId, upload.kind)
  // Only mappings to the file's own columns count: anything else sent by the browser is ignored.
  const clean: Mapping = Object.fromEntries(upload.headers.map(h => [h, mapping[h] ?? 'ignore']))
  return { upload, analysis: analyzeRows(upload.kind, upload.headers, upload.rows, clean, defs) }
}

type Existing = { id: string; label: string; row: Record<string, unknown> }

/** Records already in the CRM that match the valid rows, keyed by "email:…", "phone:…", "vat:…", "name:…". */
async function existingMatches(tx: Tx, accountId: string, analysis: Analysis): Promise<Map<string, Existing>> {
  const map = new Map<string, Existing>()
  if (analysis.valid.length === 0) return map
  if (analysis.valid[0].kind === 'contact') {
    const rows = analysis.valid as Extract<ImportRow, { kind: 'contact' }>[]
    const emails = [...new Set(rows.map(r => r.contact.email).filter((e): e is string => !!e))]
    const phones = [...new Set(rows.map(r => r.contact.phone).filter((p): p is string => !!p))]
    if (emails.length === 0 && phones.length === 0) return map
    const found = await tx
      .select()
      .from(contacts)
      .where(
        and(
          eq(contacts.accountId, accountId),
          isNull(contacts.deletedAt),
          or(emails.length ? inArray(contacts.email, emails) : undefined, phones.length ? inArray(contacts.phone, phones) : undefined),
        ),
      )
    for (const c of found) {
      const e: Existing = { id: c.id, label: personName(c) || c.email || c.phone || 'Contatto', row: c }
      if (c.email && !map.has(`email:${c.email}`)) map.set(`email:${c.email}`, e)
      if (c.phone && !map.has(`phone:${c.phone}`)) map.set(`phone:${c.phone}`, e)
    }
  } else {
    const rows = analysis.valid as Extract<ImportRow, { kind: 'company' }>[]
    const vats = [...new Set(rows.map(r => r.company.vatNumber).filter((v): v is string => !!v))]
    const names = [...new Set(rows.map(r => r.company.name.toLowerCase()))]
    const found = await tx
      .select()
      .from(companies)
      .where(
        and(
          eq(companies.accountId, accountId),
          isNull(companies.deletedAt),
          or(vats.length ? inArray(companies.vatNumber, vats) : undefined, inArray(sql`lower(${companies.name})`, names)),
        ),
      )
    for (const c of found) {
      const e: Existing = { id: c.id, label: c.name, row: c }
      if (c.vatNumber && !map.has(`vat:${c.vatNumber}`)) map.set(`vat:${c.vatNumber}`, e)
      if (!map.has(`name:${c.name.toLowerCase()}`)) map.set(`name:${c.name.toLowerCase()}`, e)
    }
  }
  return map
}

function matchKeys(r: ImportRow): { key: string; matchedOn: CrmDuplicate['matchedOn'] }[] {
  if (r.kind === 'contact') {
    return [
      ...(r.contact.email ? [{ key: `email:${r.contact.email}`, matchedOn: 'email' as const }] : []),
      ...(r.contact.phone ? [{ key: `phone:${r.contact.phone}`, matchedOn: 'phone' as const }] : []),
    ]
  }
  return [
    ...(r.company.vatNumber ? [{ key: `vat:${r.company.vatNumber}`, matchedOn: 'vat_number' as const }] : []),
    { key: `name:${r.company.name.toLowerCase()}`, matchedOn: 'name' as const },
  ]
}

export async function previewImportFor(ctx: ServiceCtx, uploadId: string, mapping: Mapping): Promise<ActionResult<Preview>> {
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const loaded = await loadAnalysis(tx, ctx, uploadId, mapping)
    if (!loaded) return fail('Il file caricato non c’è più: caricalo di nuovo.', 'not_found')
    const { analysis } = loaded
    const existing = await existingMatches(tx, ctx.accountId, analysis)
    const duplicates: CrmDuplicate[] = []
    for (const r of analysis.valid) {
      const hit = matchKeys(r).find(k => existing.has(k.key))
      if (hit) {
        const e = existing.get(hit.key)!
        duplicates.push({ row: r.row, existingId: e.id, existingLabel: e.label, matchedOn: hit.matchedOn })
      }
    }
    return ok({
      validCount: analysis.valid.length,
      errorCount: analysis.errors.length,
      errors: analysis.errors.slice(0, SHOWN),
      duplicateCount: duplicates.length,
      duplicates: duplicates.slice(0, SHOWN),
      duplicatesInFile: analysis.duplicatesInFile.slice(0, SHOWN),
      room: (await roomFor(ctx.accountId, 'contacts')).left,
    })
  })
}

const CONTACT_FIELD: Record<string, keyof ContactData> = {
  first_name: 'firstName',
  last_name: 'lastName',
  email: 'email',
  phone: 'phone',
  birth_date: 'birthDate',
  notes: 'notes',
}

const COMPANY_FIELD: Record<string, keyof CompanyData> = {
  name: 'name',
  vat_number: 'vatNumber',
  tax_code: 'taxCode',
  email: 'email',
  phone: 'phone',
  website: 'website',
  industry: 'industry',
  annual_revenue: 'annualRevenueCents',
  notes: 'notes',
}

/** Patch for "update": only the fields the file provides, and only when the cell is not empty. */
function patchFor(r: ImportRow, current: Record<string, unknown>): Record<string, unknown> {
  const data = (r.kind === 'contact' ? r.contact : r.company) as unknown as Record<string, unknown>
  const fields = r.kind === 'contact' ? CONTACT_FIELD : COMPANY_FIELD
  const patch: Record<string, unknown> = {}
  for (const m of r.mapped) {
    const field = fields[m]
    if (field && data[field] !== null && data[field] !== '') patch[field] = data[field]
  }
  const addr = data.address as Record<string, string>
  if (Object.keys(addr).length > 0) patch.address = { ...(current.address as object), ...addr }
  const custom = data.custom as Record<string, unknown>
  const filled = Object.fromEntries(Object.entries(custom).filter(([, v]) => v !== null))
  if (Object.keys(filled).length > 0) patch.custom = { ...(current.custom as object), ...filled }
  return patch
}

const CHUNK = 500

async function ensureTags(tx: Tx, accountId: string, names: string[]): Promise<Map<string, string>> {
  const wanted = [...new Set(names.map(n => n.trim()).filter(Boolean))]
  const map = new Map<string, string>()
  if (wanted.length === 0) return map
  const lower = wanted.map(n => n.toLowerCase())
  const existing = await tx
    .select({ id: tags.id, name: tags.name })
    .from(tags)
    .where(and(eq(tags.accountId, accountId), inArray(sql`lower(${tags.name})`, lower)))
  for (const t of existing) map.set(t.name.toLowerCase(), t.id)
  const missing = wanted.filter((n, i) => !map.has(lower[i]) && wanted.findIndex(x => x.toLowerCase() === n.toLowerCase()) === i)
  if (missing.length > 0) {
    const created = await tx
      .insert(tags)
      .values(missing.map(name => ({ accountId, name, color: 'slate' })))
      .onConflictDoNothing()
      .returning({ id: tags.id, name: tags.name })
    for (const t of created) map.set(t.name.toLowerCase(), t.id)
  }
  return map
}

export async function runImportFor(
  ctx: ServiceCtx,
  uploadId: string,
  mapping: Mapping,
  strategy: Strategy,
  extraTagId?: string,
  listId?: string,
): Promise<ActionResult<{ operationId: string; created: number; updated: number; skipped: number }>> {
  const denied = requirePermission(ctx, 'contacts', 'edit') ?? (listId ? requirePermission(ctx, 'lists', 'edit') : null)
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const loaded = await loadAnalysis(tx, ctx, uploadId, mapping)
    if (!loaded) return fail('Il file caricato non c’è più: caricalo di nuovo.', 'not_found')
    const { upload, analysis } = loaded
    if (analysis.valid.length === 0) return fail('Nessuna riga valida da importare.', 'invalid')
    if (extraTagId) {
      const [t] = await tx
        .select({ id: tags.id })
        .from(tags)
        .where(and(eq(tags.accountId, ctx.accountId), eq(tags.id, extraTagId)))
      if (!t) return fail('Etichetta non trovata', 'not_found')
    }
    const existing = await existingMatches(tx, ctx.accountId, analysis)
    // The plan limit is checked before starting: never half an import (plan tappa 8, Task 6).
    const fresh = analysis.valid.filter(r => strategy === 'create' || !matchKeys(r).some(k => existing.has(k.key))).length
    const over = await checkLimit(ctx.accountId, 'contacts', fresh)
    if (over) return over
    const kind = upload.kind
    const table = kind === 'contact' ? contacts : companies
    const counts = { created: 0, updated: 0, skipped: 0 }

    const { operationId } = await runBulkOperation(tx, ctx, 'import', `Import da ${upload.fileName}`, async rec => {
      // 1. Decide what each row does. Rows matching an earlier row of the same file follow the same rule.
      const toCreate: ImportRow[] = []
      const toUpdate: { id: string; row: ImportRow }[] = []
      const pending = new Map<string, ImportRow>()
      for (const r of analysis.valid) {
        const keys = matchKeys(r)
        const hit = keys.map(k => existing.get(k.key)).find(Boolean)
        const sameFile = keys.map(k => pending.get(k.key)).find(Boolean)
        if (strategy !== 'create' && hit) {
          if (strategy === 'skip') counts.skipped++
          else toUpdate.push({ id: hit.id, row: r })
          continue
        }
        if (strategy !== 'create' && sameFile) {
          counts.skipped++
          continue
        }
        toCreate.push(r)
        for (const k of keys) if (!pending.has(k.key)) pending.set(k.key, r)
      }

      // 2. New records, in batches.
      const createdIds = new Map<ImportRow, string>()
      for (let i = 0; i < toCreate.length; i += CHUNK) {
        const batch = toCreate.slice(i, i + CHUNK)
        const values = batch.map(r =>
          r.kind === 'contact'
            ? { ...r.contact, accountId: ctx.accountId, source: 'import' as const, createdBy: ctx.userId }
            : { ...r.company, accountId: ctx.accountId, createdBy: ctx.userId },
        )
        const inserted = (await tx
          .insert(table)
          .values(values as never)
          .returning()) as { id: string }[]
        inserted.forEach((row, j) => {
          createdIds.set(batch[j], row.id)
          rec.created(kind, row.id, row)
        })
      }
      counts.created = toCreate.length

      // 3. Updates of existing records, field by field.
      const touched: { id: string; row: ImportRow }[] = toCreate.map(r => ({ id: createdIds.get(r)!, row: r }))
      for (const u of toUpdate) {
        const [current] = (await tx.select().from(table).where(eq(table.id, u.id))) as Record<string, unknown>[]
        const patch = patchFor(u.row, current)
        if (Object.keys(patch).length > 0) {
          const [after] = (await tx.update(table).set(patch).where(eq(table.id, u.id)).returning()) as Record<string, unknown>[]
          rec.updated(kind, u.id, current, after)
        }
        touched.push(u)
        counts.updated++
      }

      // 4. Companies named on person rows: reuse (same VAT or name) or create, then link.
      if (kind === 'contact') await linkCompanies(tx, ctx, touched, rec)

      // 5. Tags from the file, plus the optional tag for everything imported.
      const tagIds = await ensureTags(
        tx,
        ctx.accountId,
        touched.flatMap(t => t.row.tags),
      )
      const links: { entityId: string; tagId: string }[] = []
      for (const t of touched) {
        for (const name of t.row.tags) links.push({ entityId: t.id, tagId: tagIds.get(name.toLowerCase())! })
        if (extraTagId) links.push({ entityId: t.id, tagId: extraTagId })
      }
      for (let i = 0; i < links.length; i += CHUNK) {
        const added = await tx
          .insert(entityTags)
          .values(links.slice(i, i + CHUNK).map(l => ({ accountId: ctx.accountId, entityType: kind, ...l })))
          .onConflictDoNothing()
          .returning({ entityId: entityTags.entityId, tagId: entityTags.tagId })
        for (const a of added) rec.created('entity_tag', a.entityId, { tagId: a.tagId, entityType: kind })
      }

      // 6. Consent to promotional emails declared in the file. A revocation recorded in the CRM
      //    wins over an old spreadsheet: those people are not re-subscribed.
      let consenting = touched.filter(t => t.row.kind === 'contact' && t.row.consentEmail)
      const revoked = new Set<string>()
      for (let i = 0; i < consenting.length; i += CHUNK) {
        const ids = consenting.slice(i, i + CHUNK).map(t => t.id)
        const latest = await tx
          .selectDistinctOn([consents.contactId], { contactId: consents.contactId, status: consents.status })
          .from(consents)
          .where(and(eq(consents.accountId, ctx.accountId), eq(consents.purpose, 'email_marketing'), inArray(consents.contactId, ids)))
          .orderBy(consents.contactId, desc(consents.recordedAt))
        for (const l of latest) if (l.status === 'revoked') revoked.add(l.contactId)
      }
      consenting = consenting.filter(t => !revoked.has(t.id))
      for (let i = 0; i < consenting.length; i += CHUNK) {
        await tx.insert(consents).values(
          consenting.slice(i, i + CHUNK).map(t => ({
            accountId: ctx.accountId,
            contactId: t.id,
            purpose: 'email_marketing' as const,
            status: 'granted' as const,
            source: `Import da ${upload.fileName}`,
            noticeText: DEFAULT_NOTICE.email_marketing,
            recordedBy: ctx.userId,
          })),
        )
      }

      // 6b. Optional mailing list for the imported people: only who has the consent (the one just recorded from
      //     the file counts), never who left that list before.
      if (listId && kind === 'contact')
        await addSubscriptions(
          tx,
          ctx.accountId,
          listId,
          touched.map(t => t.id),
          'import',
          ctx.userId,
        )

      // 7. Timeline: "Arrivato da un import".
      for (let i = 0; i < touched.length; i += CHUNK) {
        const events = await tx
          .insert(timelineEvents)
          .values(
            touched.slice(i, i + CHUNK).map(t => ({
              accountId: ctx.accountId,
              entityType: kind,
              entityId: t.id,
              kind: 'imported' as const,
              actorUserId: ctx.userId,
              data: { fileName: upload.fileName, row: t.row.row },
            })),
          )
          .returning({ id: timelineEvents.id, entityId: timelineEvents.entityId })
        for (const e of events) rec.created('timeline_event', e.id, { entityId: e.entityId })
      }
    })

    await tx.delete(importUploads).where(eq(importUploads.id, upload.id))
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'import',
      details: { fileName: upload.fileName, kind, strategy, ...counts, errors: analysis.errors.length },
    })
    return ok({ operationId, ...counts })
  })
}

async function linkCompanies(tx: Tx, ctx: ServiceCtx, touched: { id: string; row: ImportRow }[], rec: BulkRecorder) {
  const wanted = touched.filter(t => t.row.kind === 'contact' && t.row.companyName) as { id: string; row: Extract<ImportRow, { kind: 'contact' }> }[]
  if (wanted.length === 0) return
  const byKey = new Map<string, string>()
  const found = await tx
    .select({ id: companies.id, name: companies.name, vatNumber: companies.vatNumber })
    .from(companies)
    .where(
      and(
        eq(companies.accountId, ctx.accountId),
        isNull(companies.deletedAt),
        or(
          inArray(sql`lower(${companies.name})`, [...new Set(wanted.map(w => w.row.companyName!.toLowerCase()))]),
          ...(wanted.some(w => w.row.vatNumber)
            ? [
                inArray(
                  companies.vatNumber,
                  wanted.map(w => w.row.vatNumber).filter((v): v is string => !!v),
                ),
              ]
            : []),
        ),
      ),
    )
  for (const c of found) {
    byKey.set(`name:${c.name.toLowerCase()}`, c.id)
    if (c.vatNumber) byKey.set(`vat:${c.vatNumber}`, c.id)
  }
  for (const w of wanted) {
    const nameKey = `name:${w.row.companyName!.toLowerCase()}`
    const vatKey = w.row.vatNumber ? `vat:${w.row.vatNumber}` : null
    let companyId = (vatKey && byKey.get(vatKey)) || byKey.get(nameKey)
    if (!companyId) {
      const [created] = await tx
        .insert(companies)
        .values({ accountId: ctx.accountId, name: w.row.companyName!, vatNumber: w.row.vatNumber, createdBy: ctx.userId })
        .returning()
      rec.created('company', created.id, created)
      companyId = created.id
      byKey.set(nameKey, companyId)
      if (vatKey) byKey.set(vatKey, companyId)
    }
    const hasPrimary =
      (
        await tx
          .select({ p: contactCompanies.isPrimary })
          .from(contactCompanies)
          .where(and(eq(contactCompanies.contactId, w.id), eq(contactCompanies.isPrimary, true)))
      ).length > 0
    const linked = await tx
      .insert(contactCompanies)
      .values({ accountId: ctx.accountId, contactId: w.id, companyId, isPrimary: !hasPrimary })
      .onConflictDoNothing()
      .returning({ companyId: contactCompanies.companyId })
    for (const l of linked) rec.created('contact_company', w.id, { companyId: l.companyId })
  }
}

/** An upload already made (the list tidied by the assistant, plan tappa 9 Task 6): the wizard opens at the columns. */
export async function uploadInfoFor(ctx: ServiceCtx, uploadId: string): Promise<UploadInfo | null> {
  if (!/^[0-9a-f-]{36}$/i.test(uploadId) || requirePermission(ctx, 'contacts', 'edit')) return null
  return withUserDb(ctx.userId, async tx => {
    const [u] = await tx
      .select()
      .from(importUploads)
      .where(and(eq(importUploads.accountId, ctx.accountId), eq(importUploads.id, uploadId)))
    if (!u) return null
    const defs = await listCustomFields(tx, ctx.accountId, u.kind)
    return { uploadId: u.id, kind: u.kind, headers: u.headers, sample: u.rows.slice(0, 5), rowCount: u.rows.length, mapping: suggestColumnMapping(u.headers, defs, u.kind) }
  })
}
