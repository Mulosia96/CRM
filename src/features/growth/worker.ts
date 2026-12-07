import 'server-only'
import { and, eq, lte, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withMailDb } from '@/db/client'
import { automationRunsState, growthSettings, marketStudies, socialPosts, tasks, type MarketCounts, type SocialChannel } from '@/db/schema'
import { membersOf, notify, pickRecipients } from '@/features/notifications/service'
import { analyzeSite, type AnalyzeOpts } from '@/features/seo/analyze'
import { postRoom } from '@/features/social/service'
import { romeDay, romeLocalToUtc, utcToRomeLocal, addDays } from '@/lib/rome-time'
import { countElements, overpassQuery, sampleSites, sectorPlural, type OsmElement } from './market'
import { DEFAULT_WEEKLY } from './service'
import { weeklyPosts, type StudyFact } from './weekly'

// Farsi trovare (tappa 17): the work the CRM does alone, so that Simone does not have to.
// 1. Market studies: counted on OpenStreetMap, one at a time per worker; only numbers are saved (choice 1A).
// 2. Weekly posts: every Monday from 7:00 Rome time two posts are scheduled in the social calendar (the CRM never
//    publishes: at the time of the post the reminder of tappa 16 brings the text ready to copy).
// 3. Referrals: who arrives with a code is linked to who gave it; when they become a customer the owner gets a task
//    "Regala il mese" (the gift is given with one click, never by itself).

export const OVERPASS_URL = 'https://overpass-api.de/api/interpreter'
/** A generic name: no data of the business or of Simone goes to OpenStreetMap. */
const USER_AGENT = 'CRM-studio-di-mercato/1.0'
export const STUDY_STUCK_MS = 15 * 60_000
export const WEEKLY_HOUR = 7

export type OverpassFetch = (query: string) => Promise<OsmElement[]>

export const fetchOverpass: OverpassFetch = async query => {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 120_000)
  try {
    const r = await fetch(OVERPASS_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': USER_AGENT },
      body: new URLSearchParams({ data: query }),
      signal: ctrl.signal,
    })
    if (r.status === 429 || r.status === 504) throw new StudyError('occupato')
    if (!r.ok) throw new StudyError('servizio')
    const j = (await r.json()) as { elements?: OsmElement[]; remark?: string }
    if (j.remark && /timed out|out of memory/i.test(j.remark)) throw new StudyError('troppo_grande')
    return j.elements ?? []
  } catch (e) {
    if (e instanceof StudyError) throw e
    throw new StudyError(ctrl.signal.aborted ? 'troppo_grande' : 'servizio')
  } finally {
    clearTimeout(timer)
  }
}

export class StudyError extends Error {
  constructor(public code: 'occupato' | 'servizio' | 'troppo_grande' | 'zona') {
    super(code)
  }
}

export const STUDY_ERROR_TEXT: Record<string, string> = {
  occupato: 'OpenStreetMap è occupato in questo momento: riprova tra qualche minuto.',
  servizio: 'OpenStreetMap non ha risposto: riprova più tardi.',
  troppo_grande: 'La zona è troppo grande per questo settore: prova con una provincia o un comune.',
  zona: 'Non ho trovato la zona: controlla il nome (per esempio "Vasto", "Provincia di Chieti" o "Abruzzo").',
}

// --- 1. Market studies ----------------------------------------------------------------------------------------------

type ClaimedStudy = { id: string; account_id: string; sector: string; osm_tag: string | null; area: string; area_level: 'comune' | 'provincia' | 'regione' }

async function claimStudy(now: Date): Promise<ClaimedStudy | null> {
  await adminDb
    .update(marketStudies)
    .set({ status: 'failed', errorCode: 'servizio', finishedAt: now })
    .where(and(eq(marketStudies.status, 'running'), lte(marketStudies.startedAt, new Date(now.getTime() - STUDY_STUCK_MS))))
  const rows = (await adminDb.execute(sql`
    update market_studies set status = 'running', started_at = ${now.toISOString()}
    where id = (
      select q.id from market_studies q
      where q.status = 'queued' and public.account_writable(q.account_id)
      order by q.created_at limit 1 for update skip locked
    )
    returning id, account_id, sector, osm_tag, area, area_level`)) as unknown as ClaimedStudy[]
  return rows[0] ?? null
}

export type StudyOpts = { overpass?: OverpassFetch; analyze?: typeof analyzeSite; analyzeOpts?: AnalyzeOpts; sample?: number; random?: () => number }

/** A quick look at a sample of the sites: only averages and shares are kept, never the addresses. */
export async function sampleFacts(urls: string[], opts: StudyOpts = {}): Promise<MarketCounts['sample']> {
  const analyze = opts.analyze ?? analyzeSite
  let analysed = 0
  let sum = 0
  let noHttps = 0
  let notMobile = 0
  for (const url of urls) {
    try {
      const r = await analyze(url, { maxPages: 1, maxMs: 20_000, pauseMs: 0, maxExternal: 0, pageSpeedKey: null, ...opts.analyzeOpts })
      analysed++
      sum += r.score.total
      if (r.finalUrl.startsWith('http:')) noHttps++
      if (r.checks.some(c => c.id === 'viewport' && c.status === 'ko')) notMobile++
    } catch {
      // A site that does not answer is left out of the sample.
    }
  }
  return { analysed, avgScore: analysed ? Math.round(sum / analysed) : null, noHttps, notMobile }
}

export async function runMarketStudyOnce(now = new Date(), opts: StudyOpts = {}): Promise<{ id: string; status: 'done' | 'failed' } | null> {
  const c = await claimStudy(now)
  if (!c) return null
  let counts: MarketCounts | null = null
  let errorCode: string | null = null
  try {
    const elements = await (opts.overpass ?? fetchOverpass)(overpassQuery({ sector: c.sector, osmTag: c.osm_tag, area: c.area, level: c.area_level }))
    counts = countElements(elements)
    const urls = sampleSites(elements, opts.sample ?? 15, opts.random)
    if (urls.length) counts.sample = await sampleFacts(urls, opts)
  } catch (e) {
    errorCode = e instanceof StudyError ? e.code : 'servizio'
  }
  const status = counts ? 'done' : 'failed'
  await withMailDb(c.account_id, tx =>
    tx
      .update(marketStudies)
      .set({ status, counts, errorCode, finishedAt: new Date() })
      .where(and(eq(marketStudies.accountId, c.account_id), eq(marketStudies.id, c.id))),
  )
  return { id: c.id, status }
}

let studyBusy = false

export function kickMarketStudies(now: Date): void {
  if (studyBusy) return
  studyBusy = true
  runMarketStudyOnce(now)
    .catch(e => console.error('[growth] studio non riuscito', e))
    .finally(() => {
      studyBusy = false
    })
}

// --- 2. Weekly posts ------------------------------------------------------------------------------------------------

/** The Monday of the Rome week of `now` ('YYYY-MM-DD'). */
export function mondayOf(now: Date): string {
  const day = romeDay(now)
  const dow = new Date(`${day}T12:00:00Z`).getUTCDay() || 7
  return addDays(day, 1 - dow)
}

/** Once per week per account (claimed on growth_settings.last_week): two scheduled posts in the social calendar. */
export async function scheduleWeeklyPosts(now: Date): Promise<number> {
  const monday = mondayOf(now)
  const list = (await adminDb.execute(sql`
    select g.account_id from growth_settings g join accounts a on a.id = g.account_id
    where coalesce((a.modules->>'growth')::boolean, false)
      and (g.weekly->>'on')::boolean and (g.last_week is null or g.last_week < ${monday}::date)
      and public.account_writable(g.account_id)`)) as unknown as { account_id: string }[]
  let made = 0
  for (const { account_id } of list) {
    const claimed = await withMailDb(account_id, tx =>
      tx
        .update(growthSettings)
        .set({ lastWeek: monday, rotation: sql`${growthSettings.rotation} + 2`, updatedAt: now })
        .where(and(eq(growthSettings.accountId, account_id), sql`(${growthSettings.lastWeek} is null or ${growthSettings.lastWeek} < ${monday}::date)`))
        .returning({ weekly: growthSettings.weekly, rotation: growthSettings.rotation }),
    )
    const s = claimed[0]
    if (!s) continue
    const studies = await withMailDb(account_id, tx =>
      tx
        .select({ sector: marketStudies.sector, osmTag: marketStudies.osmTag, area: marketStudies.area, counts: marketStudies.counts })
        .from(marketStudies)
        .where(and(eq(marketStudies.accountId, account_id), eq(marketStudies.status, 'done')))
        .orderBy(sql`${marketStudies.finishedAt} desc`)
        .limit(20),
    )
    const facts: StudyFact[] = studies.filter(x => x.counts).map(x => ({ plural: sectorPlural(x.sector), area: x.area, counts: x.counts! }))
    const posts = weeklyPosts({ monday, settings: { ...DEFAULT_WEEKLY, ...s.weekly }, rotation: s.rotation - 2, studies: facts })
    for (const p of posts) {
      const at = romeLocalToUtc(p.scheduledAt)
      if (at <= now) continue
      const room = await postRoom(account_id, at)
      const status = room.ok ? 'scheduled' : 'draft'
      await withMailDb(account_id, tx =>
        tx
          .insert(socialPosts)
          .values({
            accountId: account_id,
            title: p.title.slice(0, 200),
            channels: p.channels as SocialChannel[],
            body: p.body,
            link: p.link,
            scheduledAt: at,
            status,
            note: room.ok
              ? 'Preparato da "Farsi trovare": rileggilo e cambialo se vuoi.'
              : 'Preparato da "Farsi trovare" ma il piano non ha altri post questo mese: resta in bozza.',
          }),
      )
      made++
    }
  }
  return made
}

export async function maybeScheduleWeekly(now: Date): Promise<boolean> {
  if (Number(utcToRomeLocal(now).slice(11, 13)) < WEEKLY_HOUR) return false
  const monday = mondayOf(now)
  const claimed = await adminDb
    .insert(automationRunsState)
    .values({ key: 'growth_weekly', value: monday, updatedAt: now })
    .onConflictDoUpdate({ target: automationRunsState.key, set: { value: monday, updatedAt: now }, setWhere: sql`${automationRunsState.value} < ${monday}` })
    .returning({ key: automationRunsState.key })
  if (claimed.length === 0) return false
  await scheduleWeeklyPosts(now)
  return true
}

// --- 3. Referrals ---------------------------------------------------------------------------------------------------

/**
 * Links who arrived with a code (custom field codice_passaparola) to who gave it, and marks as earned the referrals
 * whose person became a customer: the owner gets a task and a notice to give the month.
 */
export async function followReferrals(now: Date): Promise<{ linked: number; earned: number }> {
  const list = (await adminDb.execute(sql`
    select id from accounts where coalesce((modules->>'growth')::boolean, false) and public.account_writable(id)`)) as unknown as { id: string }[]
  let linked = 0
  let earned = 0
  for (const { id: accountId } of list) {
    const r = await withMailDb(accountId, async tx => {
      const added = (await tx.execute(sql`
        insert into referrals (account_id, referrer_contact_id, referred_contact_id)
        select c.account_id, k.contact_id, c.id from contacts c
        join referral_codes k on k.account_id = c.account_id and k.code = upper(trim(c.custom->>'codice_passaparola'))
        where c.account_id = ${accountId} and c.deleted_at is null and k.contact_id <> c.id
          and coalesce(c.custom->>'codice_passaparola', '') <> ''
          and not exists (select 1 from referrals r where r.account_id = c.account_id and r.referred_contact_id = c.id)
        on conflict do nothing
        returning id`)) as unknown as { id: string }[]
      const won = (await tx.execute(sql`
        update referrals r set status = 'earned', earned_at = ${now.toISOString()}
        from contacts b, contacts a
        where r.account_id = ${accountId} and r.status = 'pending'
          and b.id = r.referred_contact_id and b.stage in ('customer', 'loyal') and b.deleted_at is null
          and a.id = r.referrer_contact_id
        returning r.id,
          coalesce(nullif(trim(concat_ws(' ', a.first_name, a.last_name)), ''), a.email, 'Senza nome') as referrer,
          a.id as referrer_id,
          coalesce(nullif(trim(concat_ws(' ', b.first_name, b.last_name)), ''), b.email, 'Senza nome') as referred`)) as unknown as {
        id: string
        referrer: string
        referrer_id: string
        referred: string
      }[]
      return { added: added.length, won }
    })
    linked += r.added
    if (!r.won.length) continue
    earned += r.won.length
    const members = await membersOf(accountId)
    const recipients = pickRecipients(members, { role: 'owner' })
    await withMailDb(accountId, async tx => {
      for (const w of r.won) {
        await tx
          .insert(tasks)
          .values({
            accountId,
            title: `Regala un mese di CRM e della suite a ${w.referrer}`.slice(0, 200),
            description: `${w.referred} è diventato cliente grazie a ${w.referrer}. Dai il regalo dalla pagina Farsi trovare.`,
            dueOn: romeDay(now),
            priority: 'normal',
            assignedUserId: recipients[0]?.userId ?? null,
            contactId: w.referrer_id,
            dueNotifiedOn: romeDay(now),
          })
      }
      await notify(tx, {
        accountId,
        recipients,
        title: r.won.length === 1 ? `Un regalo da dare a ${r.won[0].referrer}` : `${r.won.length} regali del passaparola da dare`,
        body: 'Un cliente è arrivato grazie al passaparola: dai il mese in regalo.',
        bodyWithoutPerson: 'Un cliente è arrivato grazie al passaparola.',
        href: '/farsi-trovare#regali',
      })
    })
  }
  return { linked, earned }
}

const REFERRALS_EVERY_MS = 5 * 60_000
let lastReferrals = 0

export async function maybeFollowReferrals(now: Date): Promise<void> {
  if (now.getTime() - lastReferrals < REFERRALS_EVERY_MS) return
  lastReferrals = now.getTime()
  await followReferrals(now)
}

/** Called at every turn of the worker. */
export async function growthWork(now: Date): Promise<void> {
  kickMarketStudies(now)
  await maybeScheduleWeekly(now)
  await maybeFollowReferrals(now)
}
