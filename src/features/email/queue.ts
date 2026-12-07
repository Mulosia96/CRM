import 'server-only'
import { roomFor } from '@/features/billing/limits'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withMailDb, type Tx } from '@/db/client'
import {
  accounts,
  automationEmails,
  automationEnrollments,
  automations,
  campaigns,
  contacts,
  emailMessages,
  emailSettings,
  emailSuppressions,
  listSubscriptions,
  quotes,
  timelineEvents,
  type MessageKind,
} from '@/db/schema'
import { quotePdf, quotePdfName } from '@/features/sales/quote-pdf'
import type { QuoteSnapshot } from '@/features/sales/quotes'
import { currentConsentStatus } from '@/features/gdpr/consents'
import { cardStatus } from '@/features/loyalty/service'
import { LEVEL_LABEL } from '@/features/loyalty/rules'
import type { EmailContent } from './blocks'
import { brandFrom } from './brand'
import { applyMerge, type MergeData } from './merge'
import { renderEmail } from './render'
import { mailBaseUrl, signToken } from './tokens'
import { nextWindowStart } from '@/lib/rome-time'
import { testAllowlistFromEnv, type MailTransport, type OutgoingEmail } from './transport'
import { syncLinkedLists } from '@/features/mailing-lists/service'

type Claimed = {
  id: string
  account_id: string
  kind: MessageKind
  campaign_id: string | null
  contact_id: string | null
  to_email: string
  subject: string
  body: Record<string, unknown> | null
  queued_at: string | Date
  via: 'list' | 'segment' | null
  automation_id: string | null
  enrollment_id: string | null
  not_after: string | Date | null
  quote_id: string | null
}

export type QueueRun = { sent: number; skipped: number; failed: number; deferred: number }

const STUCK_AFTER_MS = 10 * 60_000
const DAY_MS = 86_400_000
/** Dates go to raw SQL as ISO text (the driver does not take Date objects there). */
const iso = (d: Date) => d.toISOString()
const romeDate = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(d)
const romeDayNumber = (d: Date) => Date.parse(romeDate(d) + 'T00:00:00Z') / DAY_MS

/** Daily limit of a new account (tappa 4 Global Constraints): 200 in days 1–7 from the first send, 1,000 in days 8–30, then none. */
export function rampLimit(firstSendAt: Date | null, now: Date): number | null {
  const day = firstSendAt ? romeDayNumber(now) - romeDayNumber(firstSendAt) + 1 : 1
  if (day <= 7) return 200
  if (day <= 30) return 1000
  return null
}

/** Promotional emails: they need consent at queue time, count in the ramp-up, stop when the account is suspended. */
const isPromotional = (kind: MessageKind) => kind === 'campaign' || kind === 'automation'
/** Emails whose links are tracked (clicks and opens). */
const isTracked = (kind: MessageKind) => kind === 'campaign' || kind === 'automation' || kind === 'single' || kind === 'test' || kind === 'quote'
/** Emails that count in the daily ramp-up of a new account. */
const RAMP_KINDS: MessageKind[] = ['campaign', 'automation']

/** Rows stuck in "sending" (the worker stopped between taking and finishing them): never sent again, counted apart. */
export async function recoverInterrupted(now = new Date()): Promise<number> {
  const rows = await adminDb
    .update(emailMessages)
    .set({ status: 'interrupted', error: 'Invio interrotto da un riavvio: non ripetuto per non mandare l’email due volte' })
    .where(and(eq(emailMessages.status, 'sending'), sql`${emailMessages.claimedAt} < ${iso(new Date(now.getTime() - STUCK_AFTER_MS))}::timestamptz`))
    .returning({ id: emailMessages.id })
  return rows.length
}

let lastListSync = 0
const LIST_SYNC_EVERY_MS = 60 * 60_000

/** Scheduled work run by the worker at every turn: due campaigns, the automations, and lists linked to a segment once an hour. */
export async function dueWork(now: Date): Promise<void> {
  // Imported here: the campaigns import rampLimit from this file.
  const { processDueCampaigns } = await import('@/features/campaigns/send')
  const { prepareIssues, skipUnapprovedIssues } = await import('@/features/automations/newsletter')
  await prepareIssues(now)
  await skipUnapprovedIssues(now)
  await processDueCampaigns(now)
  const { processSignals, runAutomationsOnce } = await import('@/features/automations/engine')
  const { maybeRunDaily } = await import('@/features/automations/daily')
  const { maybeSyncSegments } = await import('@/features/automations/segments')
  await processSignals(now)
  await maybeRunDaily(now)
  const { processManualJobs } = await import('@/features/automations/manual')
  await processManualJobs(now)
  await maybeSyncSegments(now)
  await runAutomationsOnce({ now })
  const { maybeRunMorning } = await import('@/features/sales/morning')
  await maybeRunMorning(now)
  const { maybeRunContractsMorning } = await import('@/features/contracts/morning')
  await maybeRunContractsMorning(now)
  const { maybeQueueMonthly, kickSeoScans } = await import('@/features/seo/worker')
  await maybeQueueMonthly(now)
  kickSeoScans(now)
  const { remindDuePosts } = await import('@/features/social/worker')
  await remindDuePosts(now)
  const { growthWork } = await import('@/features/growth/worker')
  await growthWork(now)
  const { noticeDueTasks } = await import('@/features/tasks/daily')
  await noticeDueTasks(now)
  const { maybeRunBillingDaily } = await import('@/features/billing/daily')
  await maybeRunBillingDaily(now)
  if (now.getTime() - lastListSync >= LIST_SYNC_EVERY_MS) {
    lastListSync = now.getTime()
    await syncLinkedLists()
  }
}

/** Takes up to `batch` queued emails of every account (skipping the ones another worker holds) and sends them. */
export async function runQueueOnce(opts: { transport: MailTransport; now?: Date; batch?: number }): Promise<QueueRun> {
  const now = opts.now ?? new Date()
  const claimed = (await adminDb.execute<Claimed>(sql`
    update email_messages set status = 'sending', claimed_at = ${iso(now)}::timestamptz
    where id in (
      select id from email_messages
      where status = 'queued' and queued_at <= ${iso(now)}::timestamptz
      order by queued_at
      limit ${opts.batch ?? 50}
      for update skip locked
    )
    returning id, account_id, kind, campaign_id, contact_id, to_email, subject, body, queued_at, via, automation_id, enrollment_id, not_after, quote_id`)) as unknown as Claimed[]

  const run: QueueRun = { sent: 0, skipped: 0, failed: 0, deferred: 0 }
  // RETURNING has no order: the oldest emails go first.
  claimed.sort((a, b) => new Date(a.queued_at).getTime() - new Date(b.queued_at).getTime())
  for (const row of claimed) {
    const outcome = await processOne(row, opts.transport, now)
    run[outcome]++
  }
  return run
}

type Prepared =
  | { outcome: 'skipped' | 'deferred' }
  | { outcome: 'send'; email: OutgoingEmail; links: string[]; campaignName: string | null; automationName: string | null; preview: string }

async function processOne(row: Claimed, transport: MailTransport, now: Date): Promise<keyof QueueRun> {
  let prepared: Prepared
  try {
    prepared = await withMailDb(row.account_id, tx => prepare(tx, row, now))
  } catch (e) {
    await finish(row, { status: 'failed', error: message(e) })
    return 'failed'
  }
  if (prepared.outcome !== 'send') return prepared.outcome

  try {
    const { providerId } = await transport.send(prepared.email)
    await withMailDb(row.account_id, async tx => {
      await tx.update(emailMessages).set({ status: 'sent', providerId, sentAt: now, links: prepared.links }).where(eq(emailMessages.id, row.id))
      if (isPromotional(row.kind)) {
        await tx
          .insert(emailSettings)
          .values({ accountId: row.account_id, firstSendAt: now })
          .onConflictDoUpdate({ target: emailSettings.accountId, set: { firstSendAt: sql`coalesce(${emailSettings.firstSendAt}, ${iso(now)}::timestamptz)` } })
      }
      if (row.contact_id && (row.kind === 'campaign' || row.kind === 'automation' || row.kind === 'single')) {
        await tx.insert(timelineEvents).values({
          accountId: row.account_id,
          entityType: 'contact',
          entityId: row.contact_id,
          kind: row.kind === 'single' ? 'email_single' : 'email_sent',
          occurredAt: now,
          data:
            row.kind === 'campaign'
              ? { messageId: row.id, campaignId: row.campaign_id, campaignName: prepared.campaignName }
              : row.kind === 'automation'
                ? { messageId: row.id, automationId: row.automation_id, automationName: prepared.automationName, subject: prepared.email.subject }
                : { messageId: row.id, subject: prepared.email.subject, preview: prepared.preview },
        })
      }
    })
    return 'sent'
  } catch (e) {
    await finish(row, { status: 'failed', error: message(e) })
    return 'failed'
  }
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 500)

async function finish(row: Claimed, set: Partial<typeof emailMessages.$inferInsert>) {
  await withMailDb(row.account_id, tx => tx.update(emailMessages).set(set).where(eq(emailMessages.id, row.id)))
}

/**
 * A campaign or automation row may wait days in the queue (ramp-up): what made the person a recipient is checked again
 * when it leaves. Returns why it no longer goes, or null.
 */
async function stillReachable(tx: Tx, row: Claimed): Promise<string | null> {
  const [c] = await tx
    .select({ email: contacts.email, deletedAt: contacts.deletedAt })
    .from(contacts)
    .where(and(eq(contacts.accountId, row.account_id), eq(contacts.id, row.contact_id!)))
  if (!c || c.deletedAt) return 'Contatto nel cestino'
  if ((c.email ?? '').trim().toLowerCase() !== row.to_email.trim().toLowerCase()) return 'Il contatto ha cambiato indirizzo email'
  if ((await currentConsentStatus(tx, row.account_id, row.contact_id!, 'email_marketing')) !== 'granted') return 'Senza consenso alle email promozionali'
  if (row.kind === 'automation') {
    const [en] = row.enrollment_id
      ? await tx
          .select({ status: automationEnrollments.status, listId: automationEnrollments.listId })
          .from(automationEnrollments)
          .where(eq(automationEnrollments.id, row.enrollment_id))
      : []
    if (!en || en.status === 'exited') return 'Uscito dall’automazione'
    if (row.via === 'list' && en.listId) {
      const [sub] = await tx
        .select({ id: listSubscriptions.id })
        .from(listSubscriptions)
        .where(and(eq(listSubscriptions.contactId, row.contact_id!), eq(listSubscriptions.listId, en.listId), eq(listSubscriptions.status, 'subscribed')))
        .limit(1)
      if (!sub) return 'Disiscritto dalla lista dell’automazione'
    }
    return null
  }
  if (row.via === 'list') {
    const [camp] = await tx.select({ audience: campaigns.audience }).from(campaigns).where(eq(campaigns.id, row.campaign_id!))
    const lists = camp?.audience.lists ?? []
    const [sub] = lists.length
      ? await tx
          .select({ id: listSubscriptions.id })
          .from(listSubscriptions)
          .where(and(eq(listSubscriptions.contactId, row.contact_id!), inArray(listSubscriptions.listId, lists), eq(listSubscriptions.status, 'subscribed')))
          .limit(1)
      : []
    if (!sub) return 'Disiscritto dalla lista della campagna'
  }
  return null
}

/** Checks blocks, suspension and ramp-up, then composes the email of one row. */
async function prepare(tx: Tx, row: Claimed, now: Date): Promise<Prepared> {
  const skip = async (reason: string): Promise<Prepared> => {
    await tx.update(emailMessages).set({ status: 'skipped', skipReason: reason }).where(eq(emailMessages.id, row.id))
    return { outcome: 'skipped' }
  }
  const email = row.to_email.trim().toLowerCase()
  const [blocked] = await tx.select({ email: emailSuppressions.email }).from(emailSuppressions).where(eq(emailSuppressions.email, email))
  if (blocked) return skip('Indirizzo bloccato: un’email precedente è rimbalzata')
  const allowlist = testAllowlistFromEnv()
  if (allowlist && !allowlist.has(email)) return skip('Indirizzo non in prova: in fase di prova partono solo le email agli indirizzi di EMAIL_TEST_ALLOWLIST')

  if (row.not_after && now.getTime() > new Date(row.not_after).getTime()) return skip('Fuori tempo: il giorno di questa email è passato')
  if (row.kind === 'campaign' || row.kind === 'automation') {
    // Read-only (plan tappa 8, Task 5): no promotional email leaves; the system emails to the owner still do.
    const [w] = (await tx.execute<{ ok: boolean }>(sql`select public.account_writable(${row.account_id}::uuid) as ok`)) as unknown as { ok: boolean }[]
    if (!w?.ok) return skip('Il CRM è in sola lettura: le email promozionali non partono')
  }
  if (row.kind === 'automation') {
    // The emails of the month include this one: past the plan limit it is skipped (campaigns are checked when they leave).
    const room = await roomFor(row.account_id, 'emailsMonth')
    if (room.limit !== null && room.used > room.limit) return skip('Limite di email del mese del piano raggiunto')
  }
  if ((row.kind === 'campaign' || row.kind === 'automation') && row.contact_id) {
    const reason = await stillReachable(tx, row)
    if (reason) return skip(reason)
  }

  const [settings] = await tx.select().from(emailSettings).where(eq(emailSettings.accountId, row.account_id))
  if (isPromotional(row.kind)) {
    if (settings?.suspendedAt) return skip('Invii sospesi per troppe segnalazioni di spam')
    // Window of the day (Rome): outside it the email waits for the next opening, without counting as an attempt.
    const opening = nextWindowStart(now, settings?.sendFromHour ?? 8, settings?.sendToHour ?? 21)
    if (opening) {
      if (row.not_after && opening.getTime() > new Date(row.not_after).getTime())
        return skip('Fuori dalla sua data: la giornata è finita fuori dalla fascia oraria')
      await tx.update(emailMessages).set({ status: 'queued', claimedAt: null, queuedAt: opening }).where(eq(emailMessages.id, row.id))
      return { outcome: 'deferred' }
    }
    const limit = rampLimit(settings?.firstSendAt ?? null, now)
    if (limit !== null) {
      const [{ today, tomorrow }] = (await tx.execute<{ today: Date; tomorrow: Date }>(sql`
        select (date_trunc('day', ${iso(now)}::timestamptz at time zone 'Europe/Rome')) at time zone 'Europe/Rome' as today,
               (date_trunc('day', ${iso(now)}::timestamptz at time zone 'Europe/Rome') + interval '1 day') at time zone 'Europe/Rome' as tomorrow`)) as unknown as {
        today: Date
        tomorrow: Date
      }[]
      const [{ n }] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(emailMessages)
        .where(
          and(
            eq(emailMessages.accountId, row.account_id),
            inArray(emailMessages.kind, RAMP_KINDS),
            inArray(emailMessages.status, ['sent', 'delivered', 'bounced', 'complained']),
            sql`${emailMessages.sentAt} >= ${iso(new Date(today))}::timestamptz`,
          ),
        )
      if (n >= limit) {
        // Back in the queue for tomorrow (Rome): the worker does not pick it again every few seconds.
        await tx
          .update(emailMessages)
          .set({ status: 'queued', claimedAt: null, queuedAt: new Date(tomorrow) })
          .where(eq(emailMessages.id, row.id))
        return { outcome: 'deferred' }
      }
    }
  }

  const [account] = await tx.select({ name: accounts.name }).from(accounts).where(eq(accounts.id, row.account_id))
  let content: EmailContent
  let campaignName: string | null = null
  let automationName: string | null = null
  if (row.kind === 'campaign') {
    const [c] = await tx.select().from(campaigns).where(eq(campaigns.id, row.campaign_id!))
    if (!c) return skip('Campagna non trovata')
    content = { subject: c.subject, preheader: c.preheader ?? undefined, blocks: c.blocks as EmailContent['blocks'] }
    campaignName = c.name
  } else if (row.kind === 'automation') {
    // The content as it is now: a change to the email before it leaves applies.
    const [m] = await tx
      .select({ subject: automationEmails.subject, preheader: automationEmails.preheader, blocks: automationEmails.blocks, automationName: automations.name })
      .from(automationEmails)
      .innerJoin(automations, eq(automations.id, automationEmails.automationId))
      .where(eq(automationEmails.id, String(row.body?.automationEmailId ?? '')))
    if (!m) return skip('Email dell’automazione non trovata')
    content = { subject: m.subject, preheader: m.preheader ?? undefined, blocks: m.blocks as EmailContent['blocks'] }
    automationName = m.automationName
  } else {
    content = row.body as EmailContent
  }
  // A quote: the PDF from the snapshot frozen when it was issued; replies go to the address of the business.
  let attachments: OutgoingEmail['attachments']
  let replyTo = settings?.replyTo || undefined
  if (row.kind === 'quote') {
    const [q] = row.quote_id
      ? await tx
          .select({ snapshot: quotes.snapshot, status: quotes.status, deletedAt: quotes.deletedAt })
          .from(quotes)
          .where(and(eq(quotes.accountId, row.account_id), eq(quotes.id, row.quote_id)))
      : []
    if (!q?.snapshot || q.deletedAt || q.status === 'cancelled') return skip('Preventivo annullato o non trovato')
    const snapshot = q.snapshot as QuoteSnapshot
    attachments = [{ filename: quotePdfName(snapshot), content: await quotePdf(snapshot), contentType: 'application/pdf' }]
    replyTo = snapshot.business.email || replyTo
  }
  // An analysis of a site (tappa 15): the PDF of that analysis, drawn now from what is saved.
  if (row.kind === 'single' && typeof row.body?.seoScanId === 'string' && typeof row.body?.seoSiteId === 'string') {
    const { seoPdf, seoPdfName, seoReportData } = await import('@/features/seo/pdf')
    const report = await seoReportData(tx, row.account_id, row.body.seoSiteId, row.body.seoScanId)
    if (!report) return skip('Analisi del sito eliminata')
    attachments = [{ filename: seoPdfName(report), content: await seoPdf(report), contentType: 'application/pdf' }]
    replyTo = report.business.email || replyTo
  }

  const merge = await mergeDataFor(tx, row, content, account.name, settings?.website ?? undefined, now)
  const base = mailBaseUrl()
  const unsubscribeToken = signToken({ m: row.id, p: 'u' })
  const promotional = isPromotional(row.kind) || row.kind === 'test'
  const rendered = renderEmail(content, {
    brand: brandFrom(settings ?? null, account.name),
    merge,
    promotional,
    unsubscribeUrl: promotional ? `${base}/disiscrizione/${unsubscribeToken}` : undefined,
    trackLink: isTracked(row.kind) ? (_url, l) => `${base}/e/c/${signToken({ m: row.id, l, p: 'c' })}` : undefined,
    openPixelUrl: isTracked(row.kind) ? `${base}/e/o/${signToken({ m: row.id, p: 'o' })}` : undefined,
  })
  const fromDomain = process.env.EMAIL_FROM_DOMAIN || 'invii.localhost'
  const senderName = brandFrom(settings ?? null, account.name).senderName.replace(/["\r\n]/g, '')
  const headers: Record<string, string> = { 'X-CRM-Message': row.id }
  if (promotional) {
    headers['List-Unsubscribe'] = `<${base}/api/email/unsubscribe/${unsubscribeToken}>, <mailto:disiscrizione@${fromDomain}?subject=${unsubscribeToken}>`
    headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click'
  }
  return {
    outcome: 'send',
    links: rendered.links,
    campaignName,
    automationName,
    preview: rendered.text.slice(0, 140),
    email: {
      from: `"${senderName}" <${senderAddress(account.name)}@${fromDomain}>`,
      replyTo,
      to: row.to_email,
      subject: applyMerge(row.kind === 'campaign' || row.kind === 'automation' ? content.subject : row.subject, merge),
      html: rendered.html,
      text: rendered.text,
      headers,
      attachments,
    },
  }
}

/** Local part of the sender address from the business name: "Pizzeria Da Lucia" → "pizzeria-da-lucia". */
export function senderAddress(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  return slug || 'attivita'
}

const LOYALTY_FIELD = /\{\{(punti|livello|premio)(\|[^}]*)?\}\}/

/** Values of the automatic fields; loyalty data is read only when the email uses it. */
async function mergeDataFor(tx: Tx, row: Claimed, content: EmailContent, accountName: string, site: string | undefined, now: Date): Promise<MergeData> {
  const data: MergeData = { attivita: accountName, sito: site }
  // A test email shows the fields filled with the example person, like the preview.
  if (row.kind === 'test') return { ...data, nome: 'Mario', punti: 120, livello: 'Fedele', premio: 'Caffè omaggio' }
  if (!row.contact_id) return data
  const [person] = await tx.select({ firstName: contacts.firstName }).from(contacts).where(eq(contacts.id, row.contact_id))
  data.nome = person?.firstName ?? undefined
  if (LOYALTY_FIELD.test(JSON.stringify(content))) {
    const card = await cardStatus(tx, row.account_id, row.contact_id, now)
    if (card.enrolled) {
      data.punti = card.points
      data.livello = LEVEL_LABEL[card.level]
      const best = card.rewards.filter(r => r.affordable).sort((a, b) => b.cost - a.cost)[0]
      data.premio = best?.name
    }
  }
  // An automation started by a reward or a level shows that one, not the best one at the moment of sending.
  if (row.kind === 'automation' && row.enrollment_id) {
    const [en] = await tx.select({ context: automationEnrollments.context }).from(automationEnrollments).where(eq(automationEnrollments.id, row.enrollment_id))
    const ctx = en?.context ?? {}
    if (typeof ctx.rewardName === 'string') data.premio = ctx.rewardName
    if (typeof ctx.level === 'string') data.livello = LEVEL_LABEL[ctx.level as keyof typeof LEVEL_LABEL] ?? data.livello
    if (typeof ctx.points === 'number' && data.punti === undefined) data.punti = ctx.points
  }
  return data
}
