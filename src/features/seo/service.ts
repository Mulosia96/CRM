import 'server-only'
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm'
import { z } from 'zod'
import { adminDb } from '@/db/admin'
import { withUserDb, type Tx } from '@/db/client'
import { companies, memberships, seoScans, seoSites, type SeoScanStatus, type SeoScanTrigger } from '@/db/schema'
import { planOf } from '@/features/billing/limits'
import { romeMonthStart } from '@/features/billing/usage'
import { accountWritable } from '@/features/billing/writable'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { isSocial, type SeoCheck, type SeoComparison } from './checks'
import { normalizeUrl, SeoFetchError } from './safe-fetch'
import { SEO_ERROR_TEXT } from './texts'

// Analisi SEO (tappa 15): the service of the pages. A site is followed once per account (same host); an analysis
// is queued here and done by the worker. Limits of the plan (choice 7A): followed sites and analyses asked by hand
// in the Rome month (the monthly ones do not count, they come with the site).

const uuid = z.string().uuid()

export const siteInput = z.object({
  url: z.string().trim().min(1, 'Scrivi l’indirizzo del sito').max(2000),
  companyId: uuid.nullable().optional(),
  monthly: z.boolean().optional(),
})
export type SiteInput = z.input<typeof siteInput>

export const siteUpdate = z.object({ companyId: uuid.nullable().optional(), monthly: z.boolean().optional(), ownerUserId: uuid.nullable().optional() })

/** The host that makes a site the same site: lowercase, without www. */
export const hostKey = (u: URL) => u.hostname.toLowerCase().replace(/^www\./, '')

/** The address as it is kept: the root of the site when only the domain was written. */
export function siteUrl(u: URL): string {
  const s = u.toString()
  return u.pathname === '/' && !u.search ? s.replace(/\/$/, '') : s
}

export type SeoLimitKind = 'seoSites' | 'seoScansMonth'

export async function seoRoom(accountId: string, kind: SeoLimitKind, now = new Date()): Promise<ActionResult<null>> {
  const plan = await planOf(accountId)
  const limit = plan?.limits[kind] ?? null
  if (limit === null || limit === undefined) return ok(null)
  const [{ n }] =
    kind === 'seoSites'
      ? await adminDb
          .select({ n: sql<number>`count(*)::int` })
          .from(seoSites)
          .where(eq(seoSites.accountId, accountId))
      : await adminDb
          .select({ n: sql<number>`count(*)::int` })
          .from(seoScans)
          .where(
            and(
              eq(seoScans.accountId, accountId),
              eq(seoScans.trigger, 'manual'),
              ne(seoScans.status, 'failed'),
              sql`${seoScans.createdAt} >= ${romeMonthStart(now).toISOString()}`,
            ),
          )
  if (n < limit) return ok(null)
  const upgrade = plan?.planKey === 'base' ? 'passa al piano Pro' : 'scrivi all’assistenza'
  return kind === 'seoSites'
    ? fail(
        `Il piano ${plan?.planName ?? ''} segue fino a ${limit} siti: per seguirne un altro elimina un sito che non ti serve più, oppure ${upgrade}.`,
        'limit_reached',
      )
    : fail(`Questo mese hai già fatto le ${limit} analisi del piano ${plan?.planName ?? ''}: le prossime dal mese nuovo, oppure ${upgrade}.`, 'limit_reached')
}

async function writable(ctx: ServiceCtx, action: 'edit' | 'delete' = 'edit'): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'seo', action)
  if (denied) return denied
  if (!(await accountWritable(ctx.accountId))) return fail('Il CRM è in sola lettura: non si fanno analisi nuove', 'forbidden')
  return ok(null)
}

function parseUrl(input: string): ActionResult<URL> {
  try {
    return ok(normalizeUrl(input))
  } catch (e) {
    const code = e instanceof SeoFetchError ? e.code : 'url_non_valido'
    return fail(SEO_ERROR_TEXT[code] ?? SEO_ERROR_TEXT.url_non_valido, 'invalid')
  }
}

async function companyOk(tx: Tx, accountId: string, companyId: string | null | undefined): Promise<boolean> {
  if (!companyId) return true
  const [c] = await tx
    .select({ id: companies.id })
    .from(companies)
    .where(and(eq(companies.accountId, accountId), eq(companies.id, companyId)))
  return !!c
}

/** Queues an analysis of a site, unless one is already waiting or running (then that one). */
async function queueScan(tx: Tx, accountId: string, siteId: string, trigger: SeoScanTrigger, userId: string | null): Promise<{ id: string; already: boolean }> {
  const [open] = await tx
    .select({ id: seoScans.id })
    .from(seoScans)
    .where(and(eq(seoScans.accountId, accountId), eq(seoScans.siteId, siteId), inArray(seoScans.status, ['queued', 'running'])))
    .limit(1)
  if (open) return { id: open.id, already: true }
  const [s] = await tx.insert(seoScans).values({ accountId, siteId, trigger, requestedBy: userId }).returning({ id: seoScans.id })
  return { id: s.id, already: false }
}

/**
 * "Nuova analisi": follows the site (or finds the one already followed with the same host) and queues an analysis.
 * From the company page `companyId` links the site to the company.
 */
export async function analyzeSiteFor(ctx: ServiceCtx, input: SiteInput): Promise<ActionResult<{ siteId: string; scanId: string }>> {
  const can = await writable(ctx)
  if (!can.ok) return can
  const parsed = siteInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Dati non validi', 'invalid')
  const url = parseUrl(parsed.data.url)
  if (!url.ok) return url
  const host = hostKey(url.data)
  if (isSocial(host)) return fail(SEO_ERROR_TEXT.social, 'invalid')
  const [existing] = await withUserDb(ctx.userId, tx =>
    tx
      .select({ id: seoSites.id, companyId: seoSites.companyId })
      .from(seoSites)
      .where(and(eq(seoSites.accountId, ctx.accountId), eq(seoSites.host, host))),
  )
  if (!existing) {
    const room = await seoRoom(ctx.accountId, 'seoSites')
    if (!room.ok) return room
  }
  const scans = await seoRoom(ctx.accountId, 'seoScansMonth')
  if (!scans.ok) return scans
  return withUserDb(ctx.userId, async tx => {
    if (!(await companyOk(tx, ctx.accountId, parsed.data.companyId))) return fail('Azienda non trovata', 'not_found')
    let siteId = existing?.id
    if (!siteId) {
      const [s] = await tx
        .insert(seoSites)
        .values({
          accountId: ctx.accountId,
          url: siteUrl(url.data),
          host,
          companyId: parsed.data.companyId ?? null,
          monthly: parsed.data.monthly ?? true,
          ownerUserId: ctx.userId,
          createdBy: ctx.userId,
        })
        .onConflictDoNothing()
        .returning({ id: seoSites.id })
      if (!s) return fail('Questo sito è già seguito: aggiorna la pagina', 'conflict')
      siteId = s.id
    } else if (parsed.data.companyId && !existing.companyId) {
      await tx
        .update(seoSites)
        .set({ companyId: parsed.data.companyId })
        .where(and(eq(seoSites.accountId, ctx.accountId), eq(seoSites.id, siteId)))
    }
    const scan = await queueScan(tx, ctx.accountId, siteId, 'manual', ctx.userId)
    return ok({ siteId, scanId: scan.id })
  })
}

/** "Analizza di nuovo" from the page of a followed site. */
export async function rescanSiteFor(ctx: ServiceCtx, siteId: string): Promise<ActionResult<{ scanId: string }>> {
  const can = await writable(ctx)
  if (!can.ok) return can
  if (!uuid.safeParse(siteId).success) return fail('Sito non trovato', 'not_found')
  const scans = await seoRoom(ctx.accountId, 'seoScansMonth')
  if (!scans.ok) return scans
  return withUserDb(ctx.userId, async tx => {
    const [s] = await tx
      .select({ id: seoSites.id })
      .from(seoSites)
      .where(and(eq(seoSites.accountId, ctx.accountId), eq(seoSites.id, siteId)))
    if (!s) return fail('Sito non trovato', 'not_found')
    const scan = await queueScan(tx, ctx.accountId, s.id, 'manual', ctx.userId)
    return ok({ scanId: scan.id })
  })
}

export async function updateSiteFor(ctx: ServiceCtx, siteId: string, input: z.input<typeof siteUpdate>): Promise<ActionResult<null>> {
  const can = await writable(ctx)
  if (!can.ok) return can
  const parsed = siteUpdate.safeParse(input)
  if (!parsed.success || !uuid.safeParse(siteId).success) return fail('Dati non validi', 'invalid')
  const v = parsed.data
  return withUserDb(ctx.userId, async tx => {
    if (!(await companyOk(tx, ctx.accountId, v.companyId))) return fail('Azienda non trovata', 'not_found')
    if (v.ownerUserId) {
      const [m] = await tx
        .select({ id: memberships.userId })
        .from(memberships)
        .where(and(eq(memberships.accountId, ctx.accountId), eq(memberships.userId, v.ownerUserId)))
      if (!m) return fail('Questa persona non fa parte del team', 'invalid')
    }
    const set: Partial<typeof seoSites.$inferInsert> = {}
    if (v.companyId !== undefined) set.companyId = v.companyId
    if (v.ownerUserId !== undefined) set.ownerUserId = v.ownerUserId
    if (v.monthly !== undefined) set.monthly = v.monthly
    if (Object.keys(set).length === 0) return ok(null)
    const done = await tx
      .update(seoSites)
      .set(set)
      .where(and(eq(seoSites.accountId, ctx.accountId), eq(seoSites.id, siteId)))
      .returning({ id: seoSites.id })
    return done.length ? ok(null) : fail('Sito non trovato', 'not_found')
  })
}

/** Stops following a site: its analyses go with it. */
export async function deleteSiteFor(ctx: ServiceCtx, siteId: string): Promise<ActionResult<null>> {
  const can = await writable(ctx, 'delete')
  if (!can.ok) return can
  if (!uuid.safeParse(siteId).success) return fail('Sito non trovato', 'not_found')
  return withUserDb(ctx.userId, async tx => {
    const done = await tx
      .delete(seoSites)
      .where(and(eq(seoSites.accountId, ctx.accountId), eq(seoSites.id, siteId)))
      .returning({ id: seoSites.id })
    return done.length ? ok(null) : fail('Sito non trovato', 'not_found')
  })
}

// ——— Reading ———

export type SiteRow = {
  id: string
  url: string
  host: string
  title: string | null
  companyId: string | null
  companyName: string | null
  ownerUserId: string | null
  monthly: boolean
  lastScore: number | null
  previousScore: number | null
  lastScannedAt: Date | null
  nextScanOn: string | null
  open: SeoScanStatus | null
}

const siteColumns = {
  id: seoSites.id,
  url: seoSites.url,
  host: seoSites.host,
  title: seoSites.title,
  companyId: seoSites.companyId,
  companyName: companies.name,
  ownerUserId: seoSites.ownerUserId,
  monthly: seoSites.monthly,
  lastScore: seoSites.lastScore,
  previousScore: sql<number | null>`(select x.score from seo_scans x where x.site_id = ${seoSites.id} and x.status = 'done'
    order by x.finished_at desc offset 1 limit 1)`,
  lastScannedAt: seoSites.lastScannedAt,
  nextScanOn: seoSites.nextScanOn,
  open: sql<SeoScanStatus | null>`(select x.status from seo_scans x where x.site_id = ${seoSites.id} and x.status in ('queued', 'running')
    order by x.created_at desc limit 1)`,
}

export async function listSitesFor(ctx: ServiceCtx): Promise<ActionResult<SiteRow[]>> {
  const denied = requirePermission(ctx, 'seo', 'view')
  if (denied) return denied
  const rows = await withUserDb(ctx.userId, tx =>
    tx
      .select(siteColumns)
      .from(seoSites)
      .leftJoin(companies, eq(companies.id, seoSites.companyId))
      .where(eq(seoSites.accountId, ctx.accountId))
      .orderBy(sql`${seoSites.lastScore} asc nulls first`, seoSites.host),
  )
  return ok(rows)
}

export type ScanRow = {
  id: string
  status: SeoScanStatus
  trigger: SeoScanTrigger
  errorCode: string | null
  score: number | null
  createdAt: Date
  finishedAt: Date | null
}

export type ScanFull = ScanRow & {
  siteId: string
  finalUrl: string | null
  byGroup: Record<string, number | null> | null
  checks: SeoCheck[]
  pages: { url: string; status: number; ms: number }[]
  pageSpeed: Record<string, unknown> | null
  comparison: SeoComparison | null
  truncated: boolean
}

const scanRowColumns = {
  id: seoScans.id,
  status: seoScans.status,
  trigger: seoScans.trigger,
  errorCode: seoScans.errorCode,
  score: seoScans.score,
  createdAt: seoScans.createdAt,
  finishedAt: seoScans.finishedAt,
}

async function fullScan(tx: Tx, accountId: string, where: ReturnType<typeof eq>): Promise<ScanFull | null> {
  const [s] = await tx
    .select()
    .from(seoScans)
    .where(and(eq(seoScans.accountId, accountId), where))
    .orderBy(desc(seoScans.finishedAt))
    .limit(1)
  if (!s) return null
  return {
    id: s.id,
    siteId: s.siteId,
    status: s.status,
    trigger: s.trigger,
    errorCode: s.errorCode,
    score: s.score,
    createdAt: s.createdAt,
    finishedAt: s.finishedAt,
    finalUrl: s.finalUrl,
    byGroup: s.byGroup ?? null,
    checks: (s.checks ?? []) as SeoCheck[],
    pages: s.pages ?? [],
    pageSpeed: s.pageSpeed ?? null,
    comparison: s.comparison ?? null,
    truncated: s.truncated,
  }
}

export type SiteDetail = { site: SiteRow; scans: ScanRow[]; last: ScanFull | null }

/** The page of a site: the site, its analyses (newest first) and the last one finished, or the one asked by `scanId`. */
export async function getSiteFor(ctx: ServiceCtx, siteId: string, scanId?: string): Promise<ActionResult<SiteDetail>> {
  const denied = requirePermission(ctx, 'seo', 'view')
  if (denied) return denied
  if (!uuid.safeParse(siteId).success || (scanId && !uuid.safeParse(scanId).success)) return fail('Sito non trovato', 'not_found')
  return withUserDb(ctx.userId, async tx => {
    const [site] = await tx
      .select(siteColumns)
      .from(seoSites)
      .leftJoin(companies, eq(companies.id, seoSites.companyId))
      .where(and(eq(seoSites.accountId, ctx.accountId), eq(seoSites.id, siteId)))
    if (!site) return fail('Sito non trovato', 'not_found')
    const scans = await tx
      .select(scanRowColumns)
      .from(seoScans)
      .where(and(eq(seoScans.accountId, ctx.accountId), eq(seoScans.siteId, siteId)))
      .orderBy(desc(seoScans.createdAt))
      .limit(60)
    const last = await fullScan(
      tx,
      ctx.accountId,
      scanId ? and(eq(seoScans.siteId, siteId), eq(seoScans.id, scanId))! : and(eq(seoScans.siteId, siteId), eq(seoScans.status, 'done'))!,
    )
    return ok({ site, scans, last })
  })
}

/** The state of one analysis, for the page that waits for it. */
export async function scanStatusFor(ctx: ServiceCtx, scanId: string): Promise<ActionResult<{ status: SeoScanStatus; errorCode: string | null }>> {
  const denied = requirePermission(ctx, 'seo', 'view')
  if (denied) return denied
  if (!uuid.safeParse(scanId).success) return fail('Analisi non trovata', 'not_found')
  const [s] = await withUserDb(ctx.userId, tx =>
    tx
      .select({ status: seoScans.status, errorCode: seoScans.errorCode })
      .from(seoScans)
      .where(and(eq(seoScans.accountId, ctx.accountId), eq(seoScans.id, scanId))),
  )
  return s ? ok(s) : fail('Analisi non trovata', 'not_found')
}

/** The site linked to a company, for its page (the one analysed last when there are more). */
export async function siteOfCompanyFor(ctx: ServiceCtx, companyId: string): Promise<SiteRow | null> {
  if (requirePermission(ctx, 'seo', 'view') || !uuid.safeParse(companyId).success) return null
  const [s] = await withUserDb(ctx.userId, tx =>
    tx
      .select(siteColumns)
      .from(seoSites)
      .leftJoin(companies, eq(companies.id, seoSites.companyId))
      .where(and(eq(seoSites.accountId, ctx.accountId), eq(seoSites.companyId, companyId)))
      .orderBy(sql`${seoSites.lastScannedAt} desc nulls last`)
      .limit(1),
  )
  return s ?? null
}
