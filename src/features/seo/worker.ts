import 'server-only'
import { and, desc, eq, lte, ne, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withMailDb } from '@/db/client'
import { automationRunsState, seoScans, seoSites, tasks } from '@/db/schema'
import { mailBaseUrl } from '@/features/email/tokens'
import { membersOf, notify, pickRecipients } from '@/features/notifications/service'
import { romeDay, utcToRomeLocal } from '@/lib/rome-time'
import { analyzeSite, SeoAnalysisError, type AnalyzeOpts } from './analyze'
import { compareScans, needsWarning, SERIOUS, type SeoCheck, type SeoComparison } from './checks'
import { SeoFetchError } from './safe-fetch'
import { CHECK_TEXT, SEO_ERROR_TEXT } from './texts'

// The analyses of the sites (tappa 15, Tasks 2 and 3), done by the worker: one at a time per worker and per account,
// outside the transactions (it can take two minutes); the result is saved as the mail role of the account, with the
// comparison with the analysis before. Every night, from 2:00 Rome time, the followed sites due are queued again
// (choice 4A). When a site gets worse (10 points or more, or a serious problem) its owner gets a task and a notice.

export const SEO_NIGHT_HOUR = 2
/** An analysis still "running" after this long was lost (worker stopped): it is closed as failed. */
export const STUCK_MS = 10 * 60_000

/** Unreachable sites count as a serious problem for the warning. */
const DOWN = new Set(['irraggiungibile', 'timeout', 'certificato'])

/** 'YYYY-MM-DD' one month later (the 31st becomes the last day of the next month). */
export function nextMonth(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m, Math.min(d, last))).toISOString().slice(0, 10)
}

type Claimed = { id: string; account_id: string; site_id: string; url: string; trigger: 'manual' | 'monthly'; requested_by: string | null }

/** Takes the oldest analysis waiting, of an account that has none running and can still write. */
async function claim(now: Date): Promise<Claimed | null> {
  await adminDb
    .update(seoScans)
    .set({ status: 'failed', errorCode: 'timeout', finishedAt: now })
    .where(and(eq(seoScans.status, 'running'), lte(seoScans.startedAt, new Date(now.getTime() - STUCK_MS))))
  const rows = (await adminDb.execute(sql`
    update seo_scans s set status = 'running', started_at = ${now.toISOString()}
    from seo_sites t
    where t.id = s.site_id and s.id = (
      select q.id from seo_scans q
      where q.status = 'queued' and public.account_writable(q.account_id)
        and not exists (select 1 from seo_scans r where r.account_id = q.account_id and r.status = 'running')
      order by q.created_at
      limit 1
      for update skip locked
    )
    returning s.id, s.account_id, s.site_id, t.url, s.trigger, s.requested_by`)) as unknown as Claimed[]
  return rows[0] ?? null
}

export type ScanOutcome = { scanId: string; status: 'done' | 'failed'; score: number | null; warned: boolean } | null

/** One analysis from the queue, start to end (awaited: tests and `kickSeoScans`). */
export async function runSeoScanOnce(now = new Date(), opts: AnalyzeOpts = {}): Promise<ScanOutcome> {
  const c = await claim(now)
  if (!c) return null
  let result: Awaited<ReturnType<typeof analyzeSite>> | null = null
  let errorCode: string | null = null
  try {
    result = await analyzeSite(c.url, { pageSpeedKey: process.env.PAGESPEED_API_KEY || null, ...opts })
  } catch (e) {
    errorCode = e instanceof SeoAnalysisError || e instanceof SeoFetchError ? e.code : 'irraggiungibile'
  }
  const end = new Date()
  const saved = await withMailDb(c.account_id, async tx => {
    const [site] = await tx
      .select()
      .from(seoSites)
      .where(and(eq(seoSites.accountId, c.account_id), eq(seoSites.id, c.site_id)))
    if (!site) return null
    const [prev] = await tx
      .select({ score: seoScans.score, checks: seoScans.checks })
      .from(seoScans)
      .where(and(eq(seoScans.accountId, c.account_id), eq(seoScans.siteId, c.site_id), eq(seoScans.status, 'done'), ne(seoScans.id, c.id)))
      .orderBy(desc(seoScans.finishedAt))
      .limit(1)
    if (!result) {
      await tx.update(seoScans).set({ status: 'failed', errorCode, finishedAt: end }).where(eq(seoScans.id, c.id))
      return { site, comparison: null, failed: true, prev: !!prev }
    }
    const comparison: SeoComparison | null =
      prev && prev.score !== null
        ? compareScans({ score: prev.score, checks: (prev.checks ?? []) as SeoCheck[] }, { score: result.score.total, checks: result.checks })
        : null
    await tx
      .update(seoScans)
      .set({
        status: 'done',
        finalUrl: result.finalUrl,
        score: result.score.total,
        byGroup: result.score.byGroup,
        checks: result.checks,
        pages: result.pages,
        pageSpeed: result.pageSpeed,
        comparison,
        truncated: result.truncated,
        finishedAt: end,
      })
      .where(eq(seoScans.id, c.id))
    await tx
      .update(seoSites)
      .set({
        lastScore: result.score.total,
        lastScannedAt: end,
        title: result.title ? result.title.slice(0, 300) : site.title,
        nextScanOn: site.monthly ? nextMonth(romeDay(end)) : null,
      })
      .where(eq(seoSites.id, site.id))
    return { site, comparison, failed: false, prev: !!prev }
  })
  if (!saved) return { scanId: c.id, status: result ? 'done' : 'failed', score: result?.score.total ?? null, warned: false }

  // The warning: the site got worse, or stopped answering after it was analysed before.
  const down = saved.failed && saved.prev && DOWN.has(errorCode ?? '')
  const worse = !saved.failed && saved.comparison && needsWarning(saved.comparison)
  let warned = false
  if (down || worse) {
    const who = saved.site.ownerUserId ?? c.requested_by
    const host = saved.site.host
    const href = `/seo/${saved.site.id}`
    const lines: string[] = []
    if (down) lines.push(SEO_ERROR_TEXT[errorCode!] ?? SEO_ERROR_TEXT.irraggiungibile)
    if (worse && saved.comparison) {
      const cmp = saved.comparison
      if (cmp.delta <= -10) lines.push(`Il punteggio è sceso di ${-cmp.delta} punti (ora ${result!.score.total} su 100).`)
      const serious = [...cmp.added, ...cmp.worse].filter(id => SERIOUS.has(id)).map(id => CHECK_TEXT[id]?.title ?? id)
      if (serious.length) lines.push(`Problemi gravi: ${serious.join(', ')}.`)
    }
    const title = down ? `Il sito ${host} non risponde` : `Il sito ${host} è peggiorato`
    const members = await membersOf(c.account_id)
    const recipients = pickRecipients(members, who ? { userIds: [who] } : { permission: [['seo', 'edit']] })
    await withMailDb(c.account_id, async tx => {
      await tx.insert(tasks).values({
        accountId: c.account_id,
        title: `Controlla il sito ${host}`.slice(0, 200),
        description: `${lines.join(' ')}\n\nApri l’analisi: ${mailBaseUrl()}${href}`,
        dueOn: romeDay(end),
        priority: 'high',
        assignedUserId: who,
        companyId: saved.site.companyId,
        // The notice of the day is sent right here: the task does not need another one at 8.
        dueNotifiedOn: romeDay(end),
      })
      await notify(tx, { accountId: c.account_id, recipients, title, body: lines.join(' '), href })
    })
    warned = true
  }
  return { scanId: c.id, status: result ? 'done' : 'failed', score: result?.score.total ?? null, warned }
}

let busy = false

/** Called at every turn of the worker: starts one analysis without waiting for it (one at a time per worker). */
export function kickSeoScans(now: Date): void {
  if (busy) return
  busy = true
  runSeoScanOnce(now)
    .catch(e => console.error('[seo] analisi non riuscita', e))
    .finally(() => {
      busy = false
    })
}

/** Queues the followed sites whose month has passed (once a night, from 2:00 Rome time). */
export async function queueMonthly(now: Date): Promise<number> {
  const today = romeDay(now)
  const due = (await adminDb.execute<{ account_id: string }>(sql`
    select distinct account_id from seo_sites
    where monthly and next_scan_on <= ${today}::date and public.account_writable(account_id)`)) as unknown as { account_id: string }[]
  let queued = 0
  for (const a of due) {
    queued += await withMailDb(a.account_id, async tx => {
      const sites = await tx
        .select({ id: seoSites.id })
        .from(seoSites)
        .where(and(eq(seoSites.accountId, a.account_id), eq(seoSites.monthly, true), lte(seoSites.nextScanOn, today)))
      let n = 0
      for (const s of sites) {
        const [open] = await tx
          .select({ id: seoScans.id })
          .from(seoScans)
          .where(and(eq(seoScans.siteId, s.id), sql`${seoScans.status} in ('queued', 'running')`))
          .limit(1)
        // Moved on at once: a site queued tonight is not queued again tomorrow, even if the analysis fails.
        await tx
          .update(seoSites)
          .set({ nextScanOn: nextMonth(today) })
          .where(eq(seoSites.id, s.id))
        if (open) continue
        await tx.insert(seoScans).values({ accountId: a.account_id, siteId: s.id, trigger: 'monthly' })
        n++
      }
      return n
    })
  }
  return queued
}

/** Runs once a night after 2 in Rome, also if the worker restarts. */
export async function maybeQueueMonthly(now: Date): Promise<boolean> {
  if (Number(utcToRomeLocal(now).slice(11, 13)) < SEO_NIGHT_HOUR) return false
  const today = romeDay(now)
  const claimed = await adminDb
    .insert(automationRunsState)
    .values({ key: 'seo_monthly', value: today, updatedAt: now })
    .onConflictDoUpdate({ target: automationRunsState.key, set: { value: today, updatedAt: now }, setWhere: sql`${automationRunsState.value} < ${today}` })
    .returning({ key: automationRunsState.key })
  if (claimed.length === 0) return false
  await queueMonthly(now)
  return true
}
