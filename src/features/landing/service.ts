import 'server-only'
import { and, asc, desc, eq, inArray, isNotNull, ne, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withSiteDb, withUserDb, type Tx } from '@/db/client'
import {
  accounts,
  automationEmails,
  emailSettings,
  automations,
  campaigns,
  forms,
  landingPages,
  pageTemplates,
  pageVisits,
  timelineEvents,
  type LandingStatus,
  type VisitSource,
} from '@/db/schema'
import { planOf } from '@/features/billing/limits'
import { accountWritable } from '@/features/billing/writable'
import { DEFAULT_PRIMARY } from '@/features/email/brand'
import { cleanBlocks } from '@/features/email/sanitize'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { romeDay } from '@/lib/rome-time'
import type { ServiceCtx } from '@/lib/service-ctx'
import { blankContent, formsOf, landingContentSchema, slugify, type LandingContent, type PageBlock } from './blocks'
import { readyTemplate, type ReadyTemplateKey } from './templates'

// Landing pages (tappa 13, Tasks 3–5): the draft, "Pubblica" (copies the draft into the public version), "Spegni",
// the business's own templates. The public page reads only the published version, through the site role.

export type PageRow = {
  id: string
  name: string
  slug: string
  status: LandingStatus
  publishedAt: Date | null
  updatedAt: Date
  visits: number
  submissions: number
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The pages with visits and submissions since they exist (Task 3: the list with the percentage). */
export async function listPages(tx: Tx, accountId: string): Promise<PageRow[]> {
  const pages = await tx
    .select({
      id: landingPages.id,
      name: landingPages.name,
      slug: landingPages.slug,
      status: landingPages.status,
      publishedAt: landingPages.publishedAt,
      updatedAt: landingPages.updatedAt,
    })
    .from(landingPages)
    .where(eq(landingPages.accountId, accountId))
    .orderBy(desc(landingPages.updatedAt))
  if (pages.length === 0) return []
  const ids = pages.map(p => p.id)
  const visits = await tx
    .select({ pageId: pageVisits.pageId, n: sql<number>`sum(${pageVisits.visits})::int` })
    .from(pageVisits)
    .where(and(eq(pageVisits.accountId, accountId), inArray(pageVisits.pageId, ids)))
    .groupBy(pageVisits.pageId)
  const sent = await tx
    .select({ pageId: sql<string>`${timelineEvents.data}->>'pageId'`, n: sql<number>`count(*)::int` })
    .from(timelineEvents)
    .where(
      and(eq(timelineEvents.accountId, accountId), eq(timelineEvents.kind, 'form'), sql`${timelineEvents.data}->>'pageId' = any(${sql.param(ids)}::text[])`),
    )
    .groupBy(sql`${timelineEvents.data}->>'pageId'`)
  return pages.map(p => ({ ...p, visits: visits.find(v => v.pageId === p.id)?.n ?? 0, submissions: sent.find(s => s.pageId === p.id)?.n ?? 0 }))
}

export type PageFull = PageRow & { draft: LandingContent; published: LandingContent | null }

export async function getPage(tx: Tx, accountId: string, id: string): Promise<PageFull | null> {
  if (!UUID.test(id)) return null
  const [p] = await tx
    .select()
    .from(landingPages)
    .where(and(eq(landingPages.accountId, accountId), eq(landingPages.id, id)))
  if (!p) return null
  return { ...p, visits: 0, submissions: 0 }
}

/** Every text block cleaned (also inside columns): what is saved and what the page shows. */
function cleanContent(c: LandingContent): LandingContent {
  return { ...c, sections: c.sections.map(s => ({ ...s, columns: s.columns.map(col => cleanBlocks(col as never) as unknown as PageBlock[]) })) }
}

async function freeSlug(tx: Tx, accountId: string, wanted: string, except?: string): Promise<string> {
  const base = slugify(wanted)
  const taken = new Set(
    (
      await tx
        .select({ slug: landingPages.slug })
        .from(landingPages)
        .where(and(eq(landingPages.accountId, accountId), except ? ne(landingPages.id, except) : undefined))
    ).map(r => r.slug),
  )
  if (!taken.has(base)) return base
  for (let i = 2; ; i++) {
    const s = `${base.slice(0, 56)}-${i}`
    if (!taken.has(s)) return s
  }
}

export type NewPage = { name: string; template?: ReadyTemplateKey; templateId?: string }

export async function createPageFor(ctx: ServiceCtx, input: NewPage): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'sites', 'edit')
  if (denied) return denied
  const name = input.name?.trim()
  if (!name || name.length > 80) return fail('Dai un nome alla pagina (al massimo 80 caratteri)', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    let draft: LandingContent = blankContent(name)
    if (input.templateId) {
      const [t] = await tx
        .select({ content: pageTemplates.content })
        .from(pageTemplates)
        .where(and(eq(pageTemplates.accountId, ctx.accountId), eq(pageTemplates.id, input.templateId)))
      if (!t) return fail('Modello non trovato', 'not_found')
      draft = { ...t.content, meta: { ...t.content.meta, title: name } }
    } else if (input.template) {
      const ready = readyTemplate(input.template)
      if (!ready) return fail('Modello non trovato', 'not_found')
      draft = await ready.build(tx, ctx.accountId, name)
    }
    const [row] = await tx
      .insert(landingPages)
      .values({ accountId: ctx.accountId, name, slug: await freeSlug(tx, ctx.accountId, name), draft, createdBy: ctx.userId })
      .returning({ id: landingPages.id })
    return ok({ id: row.id })
  })
}

export type DraftInput = { name: string; slug: string; draft: unknown }

/** The draft is saved (by hand or every 30 seconds): the public page does not change until "Pubblica". */
export async function saveDraftFor(ctx: ServiceCtx, id: string, input: DraftInput): Promise<ActionResult<{ slug: string }>> {
  const denied = requirePermission(ctx, 'sites', 'edit')
  if (denied) return denied
  const parsed = landingContentSchema.safeParse(input.draft)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Pagina non valida', 'invalid')
  const name = input.name?.trim()
  if (!name || name.length > 80) return fail('Dai un nome alla pagina (al massimo 80 caratteri)', 'invalid')
  const slug = slugify(input.slug || name)
  return withUserDb(ctx.userId, async tx => {
    const [p] = await tx
      .select({ status: landingPages.status, slug: landingPages.slug })
      .from(landingPages)
      .where(and(eq(landingPages.accountId, ctx.accountId), eq(landingPages.id, id)))
    if (!p) return fail('Pagina non trovata', 'not_found')
    if (slug !== p.slug) {
      if ((await freeSlug(tx, ctx.accountId, slug, id)) !== slug) return fail('Un’altra pagina usa già questo nome nel link', 'conflict')
      // A published link already shared would break: it changes only while the page is not online.
      if (p.status === 'published') return fail('Il nome nel link si cambia solo quando la pagina è spenta o in bozza', 'invalid')
    }
    const forms = await formsExist(tx, ctx.accountId, formsOf(parsed.data))
    if (!forms.ok) return forms
    await tx
      .update(landingPages)
      .set({ name, slug, draft: cleanContent(parsed.data), updatedAt: new Date() })
      .where(eq(landingPages.id, id))
    return ok({ slug })
  })
}

async function formsExist(tx: Tx, accountId: string, ids: string[]): Promise<ActionResult<null>> {
  if (ids.length === 0) return ok(null)
  const found = await tx
    .select({ id: forms.id })
    .from(forms)
    .where(and(eq(forms.accountId, accountId), inArray(forms.id, ids)))
  return found.length === ids.length ? ok(null) : fail('Un modulo della pagina non esiste più: scegline un altro', 'invalid')
}

/** The name of the business in the links (choice 1A): taken once, from its name; another business may have it. */
export async function ensurePublicSlug(tx: Tx, accountId: string): Promise<string | null> {
  const [a] = await tx.select({ name: accounts.name, slug: accounts.publicSlug }).from(accounts).where(eq(accounts.id, accountId))
  if (!a) return null
  if (a.slug) return a.slug
  const base = slugify(a.name, 40)
  for (let i = 1; i < 50; i++) {
    const wanted = i === 1 ? base : `${base.slice(0, 36)}-${i}`
    const [r] = (await tx.execute(sql`select public.claim_public_slug(${accountId}::uuid, ${wanted}) as slug`)) as unknown as { slug: string | null }[]
    if (r?.slug) return r.slug
  }
  return null
}

/** How many pages the plan lets the business keep online (choice 6A); null = no limit. */
export async function publishRoom(accountId: string, publishing = 1): Promise<ActionResult<null>> {
  const plan = await planOf(accountId)
  const limit = plan?.limits.landingPages ?? null
  if (limit === null || limit === undefined) return ok(null)
  const [{ n }] = await adminDb
    .select({ n: sql<number>`count(*)::int` })
    .from(landingPages)
    .where(and(eq(landingPages.accountId, accountId), eq(landingPages.status, 'published')))
  if (n + publishing <= limit) return ok(null)
  const upgrade = plan?.planKey === 'base' ? 'passa al piano Pro o spegni un’altra pagina' : 'spegni un’altra pagina'
  return fail(`Il piano ${plan?.planName ?? ''} tiene online fino a ${limit} landing page: per pubblicarne un’altra ${upgrade}.`, 'limit_reached')
}

/** "Pubblica": the draft becomes the public version; the forms on the page must be active. */
export async function publishFor(ctx: ServiceCtx, id: string): Promise<ActionResult<{ url: string }>> {
  const denied = requirePermission(ctx, 'sites', 'send')
  if (denied) return denied
  if (!(await accountWritable(ctx.accountId))) return fail('Il CRM è in sola lettura: le pagine non si pubblicano', 'forbidden')
  const current = await withUserDb(ctx.userId, tx => getPage(tx, ctx.accountId, id))
  if (!current) return fail('Pagina non trovata', 'not_found')
  if (current.status !== 'published') {
    const room = await publishRoom(ctx.accountId)
    if (!room.ok) return room
  }
  return withUserDb(ctx.userId, async tx => {
    const ids = formsOf(current.draft)
    if (ids.length) {
      const active = await tx
        .select({ id: forms.id, name: forms.name, privacyUrl: forms.privacyUrl })
        .from(forms)
        .where(and(eq(forms.accountId, ctx.accountId), inArray(forms.id, ids), eq(forms.active, true)))
      if (active.length !== ids.length) return fail('Un modulo della pagina è spento o non esiste più: accendilo o scegline un altro', 'invalid')
      // Consents as the law asks: every form online shows the link to the privacy notice of the business.
      const noPrivacy = active.find(f => !f.privacyUrl)
      if (noPrivacy) return fail(`Il modulo “${noPrivacy.name}” non ha il link alla tua informativa privacy: aggiungilo in Moduli`, 'invalid')
    }
    if (!current.draft.meta.title.trim()) return fail('Scrivi il titolo per Google e i social nelle impostazioni della pagina', 'invalid')
    const account = await ensurePublicSlug(tx, ctx.accountId)
    if (!account) return fail('Non riesco a creare il link della tua attività: riprova', 'conflict')
    await tx
      .update(landingPages)
      .set({ status: 'published', published: current.draft, publishedAt: new Date() })
      .where(and(eq(landingPages.accountId, ctx.accountId), eq(landingPages.id, id)))
    return ok({ url: pagePath(account, current.slug) })
  })
}

/** "Spegni": whoever opens the link reads "Questa pagina non è più disponibile". */
export async function switchOffFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'sites', 'send')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const r = await tx
      .update(landingPages)
      .set({ status: 'off' })
      .where(and(eq(landingPages.accountId, ctx.accountId), eq(landingPages.id, id), eq(landingPages.status, 'published')))
      .returning({ id: landingPages.id })
    return r.length ? ok(null) : fail('La pagina non è pubblicata', 'not_found')
  })
}

/** Campaigns and automation emails that link the page (Task 8: "Collegato a"). */
export async function pageUsedBy(tx: Tx, accountId: string, id: string) {
  const [p] = await tx
    .select({ slug: landingPages.slug, account: accounts.publicSlug })
    .from(landingPages)
    .innerJoin(accounts, eq(accounts.id, landingPages.accountId))
    .where(and(eq(landingPages.accountId, accountId), eq(landingPages.id, id)))
  if (!p?.account) return { campaigns: [], automations: [] }
  const needle = `%/p/${p.account}/${p.slug}%`
  const c = await tx
    .select({ id: campaigns.id, name: campaigns.name })
    .from(campaigns)
    .where(and(eq(campaigns.accountId, accountId), sql`${campaigns.blocks}::text like ${needle}`))
  const a = await tx
    .selectDistinct({ id: automations.id, name: automations.name, status: automations.status })
    .from(automationEmails)
    .innerJoin(automations, eq(automations.id, automationEmails.automationId))
    .where(and(eq(automationEmails.accountId, accountId), sql`${automationEmails.blocks}::text like ${needle}`))
  return { campaigns: c, automations: a }
}

export async function deletePageFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'sites', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const page = await getPage(tx, ctx.accountId, id)
    if (!page) return fail('Pagina non trovata', 'not_found')
    if (page.status === 'published') {
      const used = await pageUsedBy(tx, ctx.accountId, id)
      const on = used.automations.filter(a => a.status === 'active')
      if (on.length) return fail(`La pagina è usata dall’automazione accesa “${on[0].name}”: spegnila o togli il link prima di eliminarla`, 'conflict')
    }
    await tx.delete(landingPages).where(and(eq(landingPages.accountId, ctx.accountId), eq(landingPages.id, id)))
    return ok(null)
  })
}

export async function saveAsTemplateFor(ctx: ServiceCtx, id: string, name: string): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'sites', 'edit')
  if (denied) return denied
  const n = name?.trim()
  if (!n || n.length > 80) return fail('Dai un nome al modello', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const page = await getPage(tx, ctx.accountId, id)
    if (!page) return fail('Pagina non trovata', 'not_found')
    const [t] = await tx.insert(pageTemplates).values({ accountId: ctx.accountId, name: n, content: page.draft }).returning({ id: pageTemplates.id })
    return ok({ id: t.id })
  })
}

export async function listOwnTemplates(tx: Tx, accountId: string) {
  return tx
    .select({ id: pageTemplates.id, name: pageTemplates.name })
    .from(pageTemplates)
    .where(eq(pageTemplates.accountId, accountId))
    .orderBy(asc(pageTemplates.name))
}

export async function deleteTemplateFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'sites', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const r = await tx
      .delete(pageTemplates)
      .where(and(eq(pageTemplates.accountId, ctx.accountId), eq(pageTemplates.id, id)))
      .returning({ id: pageTemplates.id })
    return r.length ? ok(null) : fail('Modello non trovato', 'not_found')
  })
}

/** The published pages, for "Collega una landing page" in campaigns and automations (Task 5). */
export async function publishedPages(tx: Tx, accountId: string): Promise<{ id: string; name: string; path: string }[]> {
  const rows = await tx
    .select({ id: landingPages.id, name: landingPages.name, slug: landingPages.slug, account: accounts.publicSlug })
    .from(landingPages)
    .innerJoin(accounts, eq(accounts.id, landingPages.accountId))
    .where(and(eq(landingPages.accountId, accountId), eq(landingPages.status, 'published'), isNotNull(accounts.publicSlug)))
    .orderBy(asc(landingPages.name))
  return rows.map(r => ({ id: r.id, name: r.name, path: pagePath(r.account!, r.slug) }))
}

export const pagePath = (account: string, page: string) => `/p/${account}/${page}`

/**
 * The published pages a button of an email can link to ("Collega una landing page"). Email links must be https,
 * so on a CRM without its https address (in development) there is none to offer.
 */
export async function linkablePages(tx: Tx, accountId: string): Promise<{ name: string; url: string }[]> {
  const base = publicBase()
  if (!base.startsWith('https://')) return []
  return (await publishedPages(tx, accountId)).map(p => ({ name: p.name, url: `${base}${p.path}` }))
}

/** The address of the CRM (the links change by themselves when the domain comes: choice 1A). */
export function publicBase(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '')
}

// --- The public side --------------------------------------------------------------------------------------------

export type PublicPage = {
  accountId: string
  id: string
  name: string
  status: LandingStatus
  content: LandingContent | null
  brand: { name: string; logoUrl: string | null; primaryColor: string; footerText: string }
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** The page a visitor opens: only the account is found with adminDb, the rest is read as the site role. */
export async function publicPage(accountSlug: string, pageSlug: string): Promise<PublicPage | null> {
  if (!SLUG.test(accountSlug) || !SLUG.test(pageSlug) || accountSlug.length > 40 || pageSlug.length > 60) return null
  const [a] = await adminDb.select({ id: accounts.id, name: accounts.name }).from(accounts).where(eq(accounts.publicSlug, accountSlug))
  if (!a) return null
  const found = await withSiteDb(a.id, async tx => {
    const [p] = await tx
      .select({ id: landingPages.id, name: landingPages.name, status: landingPages.status, published: landingPages.published })
      .from(landingPages)
      .where(and(eq(landingPages.accountId, a.id), eq(landingPages.slug, pageSlug)))
    // The style of the business: only logo, colour and footer (column grants, migration 0101).
    const [s] = await tx
      .select({ logoUrl: emailSettings.logoUrl, primaryColor: emailSettings.primaryColor, footerText: emailSettings.footerText })
      .from(emailSettings)
      .where(eq(emailSettings.accountId, a.id))
    return { p, s }
  })
  const { p, s } = found
  if (!p || p.status === 'draft') return null
  return {
    accountId: a.id,
    id: p.id,
    name: p.name,
    status: p.status,
    content: p.status === 'published' ? p.published : null,
    brand: { name: a.name, logoUrl: s?.logoUrl || null, primaryColor: s?.primaryColor || DEFAULT_PRIMARY, footerText: s?.footerText || '' },
  }
}

/**
 * A visit, counted without cookies (choice 4A); a new person only for a visitor who accepted the banner (4B).
 * `person` alone: the visitor said yes after the visit was already counted.
 */
export async function recordVisit(pageId: string, source: VisitSource, kind: 'visit' | 'person' | 'visit_person', now = new Date()): Promise<boolean> {
  if (!UUID.test(pageId)) return false
  const [p] = await adminDb
    .select({ accountId: landingPages.accountId })
    .from(landingPages)
    .where(and(eq(landingPages.id, pageId), eq(landingPages.status, 'published')))
  if (!p) return false
  const visits = kind === 'person' ? 0 : 1
  const people = kind === 'visit' ? 0 : 1
  await withSiteDb(p.accountId, tx =>
    tx
      .insert(pageVisits)
      .values({ accountId: p.accountId, pageId, day: romeDay(now), source, visits, people })
      .onConflictDoUpdate({
        target: [pageVisits.pageId, pageVisits.day, pageVisits.source],
        set: { visits: sql`${pageVisits.visits} + ${visits}`, people: sql`${pageVisits.people} + ${people}` },
      }),
  )
  return true
}

// --- Results (Task 7) -------------------------------------------------------------------------------------------

export type PageStats = {
  visits: number
  people: number
  submissions: number
  byDay: { day: string; visits: number; submissions: number }[]
  bySource: { source: VisitSource; visits: number; submissions: number }[]
}

/** Visits, people (only who accepted the cookie), submissions and where they come from, in the last `days` days. */
export async function pageStats(tx: Tx, accountId: string, id: string, days = 30, now = new Date()): Promise<PageStats> {
  const since = romeDay(new Date(now.getTime() - (days - 1) * 86_400_000))
  const v = await tx
    .select({ day: pageVisits.day, source: pageVisits.source, visits: pageVisits.visits, people: pageVisits.people })
    .from(pageVisits)
    .where(and(eq(pageVisits.accountId, accountId), eq(pageVisits.pageId, id), sql`${pageVisits.day} >= ${since}`))
  const s = (await tx.execute(sql`
    select (occurred_at at time zone 'Europe/Rome')::date::text as day, coalesce(data->>'from', 'other') as source, count(*)::int as n
    from public.timeline_events
    where account_id = ${accountId} and kind = 'form' and data->>'pageId' = ${id}
      and (occurred_at at time zone 'Europe/Rome')::date >= ${since}::date
    group by 1, 2`)) as unknown as { day: string; source: VisitSource; n: number }[]
  const byDay = new Map<string, { visits: number; submissions: number }>()
  const bySource = new Map<VisitSource, { visits: number; submissions: number }>()
  for (const r of v) {
    byDay.set(r.day, { visits: (byDay.get(r.day)?.visits ?? 0) + r.visits, submissions: byDay.get(r.day)?.submissions ?? 0 })
    bySource.set(r.source, { visits: (bySource.get(r.source)?.visits ?? 0) + r.visits, submissions: bySource.get(r.source)?.submissions ?? 0 })
  }
  for (const r of s) {
    byDay.set(r.day, { visits: byDay.get(r.day)?.visits ?? 0, submissions: (byDay.get(r.day)?.submissions ?? 0) + r.n })
    bySource.set(r.source, { visits: bySource.get(r.source)?.visits ?? 0, submissions: (bySource.get(r.source)?.submissions ?? 0) + r.n })
  }
  return {
    visits: v.reduce((a, r) => a + r.visits, 0),
    people: v.reduce((a, r) => a + r.people, 0),
    submissions: s.reduce((a, r) => a + r.n, 0),
    byDay: [...byDay.entries()].map(([day, x]) => ({ day, ...x })).sort((a, b) => b.day.localeCompare(a.day)),
    bySource: [...bySource.entries()].map(([source, x]) => ({ source, ...x })).sort((a, b) => b.visits - a.visits),
  }
}
