import 'server-only'
import { checkLimit, limitMessage, roomFor } from '@/features/billing/limits'
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { and, count, eq, inArray, isNull, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { asMailRole, withMailDb, withUserDb } from '@/db/client'
import { campaigns, emailMessages, emailSettings } from '@/db/schema'
import { rampLimit } from '@/features/email/queue'
import { DEFAULT_WEEKLY_ADVICE, overWeeklyAdvice } from '@/features/email/weekly-advice'
import { syncLinkedLists } from '@/features/mailing-lists/service'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { romeLocalToUtc } from '@/lib/rome-time'
import type { ServiceCtx } from '@/lib/service-ctx'
import { resolveAudience, type AudienceResult } from './audience'
import { getCampaign, type CampaignRow } from './service'

const SUMMARY_VALID_MS = 30 * 60_000
const CHUNK = 1000

function secret(): string {
  const s = process.env.EMAIL_LINK_SECRET
  if (s && s.length >= 32) return s
  if (process.env.NODE_ENV === 'production') throw new Error('EMAIL_LINK_SECRET mancante')
  return 'solo-per-sviluppo-e-test-non-usare-online-0123456789'
}

/** What the person confirmed in the summary: the audience and the email exactly as they were. */
function fingerprint(c: Pick<CampaignRow, 'audience' | 'subject' | 'preheader' | 'blocks'>): string {
  return createHash('sha256')
    .update(JSON.stringify([c.audience, c.subject, c.preheader ?? null, c.blocks]))
    .digest('base64url')
}

type SummaryPayload = { c: string; f: string; n: number; e: number }

/** A small signed payload (summaries of campaigns and automations): readable, but not changeable. */
export function signPayload(p: object): string {
  const data = Buffer.from(JSON.stringify(p)).toString('base64url')
  return `${data}.${createHmac('sha256', secret()).update(data).digest('base64url')}`
}

export function readPayload<T>(token: string): T | null {
  const [data, sig] = token.split('.')
  if (!data || !sig) return null
  const expected = createHmac('sha256', secret()).update(data).digest()
  const given = Buffer.from(sig, 'base64url')
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  try {
    return JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as T
  } catch {
    return null
  }
}

const signSummary = (p: SummaryPayload) => signPayload(p)
const readSummary = (token: string) => readPayload<SummaryPayload>(token)

/** Why a summary token no longer approves this campaign (null when it does). */
export function checkSummaryToken(token: string, c: Pick<CampaignRow, 'id' | 'audience' | 'subject' | 'preheader' | 'blocks'>, now: Date): string | null {
  const s = readSummary(token)
  if (!s || s.c !== c.id || s.e < now.getTime()) return 'Rivedi il riepilogo prima di continuare'
  if (fingerprint(c) !== s.f) return 'L’email è cambiata dopo il riepilogo: rivedilo'
  if (s.n === 0) return 'Nessuno la riceverebbe: cambia il pubblico'
  return null
}

export type CampaignSummary = AudienceResult['excluded'] & {
  recipients: number
  /** Promotional emails that can still leave today because of the ramp-up of new accounts (null = no limit). */
  todayLimit: number | null
  /** Emails of the month the plan still allows (null = no limit): "Questo mese puoi mandare ancora 1.400 email". */
  monthLeft: number | null
  monthMessage: string | null
  suspended: boolean
  /** Recipients who already got the advised number of promotional emails this week (advice, not a limit). */
  overAdvice: number
  weeklyAdvice: number
  skipOverAdvice: boolean
  /** The window of the promotional emails, Rome hours. */
  window: { from: number; to: number }
  token: string
}

/** The mandatory summary before sending (design §5.9): how many receive it, how many are left out and why. */
export async function summaryFor(ctx: ServiceCtx, campaignId: string, now = new Date()): Promise<ActionResult<CampaignSummary>> {
  const denied = requirePermission(ctx, 'campaigns', 'view')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const c = await getCampaign(tx, ctx.accountId, campaignId)
    if (!c) return fail('Campagna non trovata', 'not_found')
    // Resolved as the worker will resolve it (crm_mail): a segment on orders counts the same for a role that does not see them.
    // Only the counts reach the page.
    const audience = await asMailRole(tx, ctx.accountId, () => resolveAudience(tx, ctx.accountId, c.audience, now))
    const [settings] = await tx.select().from(emailSettings).where(eq(emailSettings.accountId, ctx.accountId))
    const limit = rampLimit(settings?.firstSendAt ?? null, now)
    let todayLimit: number | null = null
    if (limit !== null) {
      const [{ n }] = await tx
        .select({ n: count() })
        .from(emailMessages)
        .where(
          and(
            eq(emailMessages.accountId, ctx.accountId),
            inArray(emailMessages.kind, ['campaign', 'automation']),
            sql`${emailMessages.sentAt} >= (date_trunc('day', ${now.toISOString()}::timestamptz at time zone 'Europe/Rome')) at time zone 'Europe/Rome'`,
          ),
        )
      todayLimit = Math.max(0, limit - n)
    }
    const busy = c.audience.skipOverAdvice
      ? []
      : await asMailRole(tx, ctx.accountId, () =>
          overWeeklyAdvice(
            tx,
            ctx.accountId,
            audience.recipients.map(r => r.contactId),
            now,
          ),
        )
    const room = await roomFor(ctx.accountId, 'emailsMonth')
    return ok({
      ...audience.excluded,
      recipients: audience.recipients.length,
      todayLimit,
      monthLeft: room.left,
      monthMessage: room.left === null ? null : limitMessage(room),
      suspended: !!settings?.suspendedAt,
      overAdvice: busy.length,
      weeklyAdvice: settings?.weeklyAdvice ?? DEFAULT_WEEKLY_ADVICE,
      skipOverAdvice: !!c.audience.skipOverAdvice,
      window: { from: settings?.sendFromHour ?? 8, to: settings?.sendToHour ?? 21 },
      token: signSummary({ c: c.id, f: fingerprint(c), n: audience.recipients.length, e: now.getTime() + SUMMARY_VALID_MS }),
    })
  })
}

/**
 * Sends now or at a time (Rome) a draft whose summary was just seen. Needs the permission to send:
 * who can only edit prepares the draft, and someone with the permission sends it.
 */
export async function sendCampaignFor(
  ctx: ServiceCtx,
  campaignId: string,
  when: { at: 'now' } | { at: string },
  summaryToken: string,
  now = new Date(),
): Promise<ActionResult<{ scheduledAt: Date }>> {
  const denied = requirePermission(ctx, 'campaigns', 'send')
  if (denied) return denied
  const s = readSummary(summaryToken)
  if (!s || s.c !== campaignId || s.e < now.getTime()) return fail('Rivedi il riepilogo prima di inviare', 'invalid')
  let at: Date
  try {
    at = when.at === 'now' ? now : romeLocalToUtc(when.at)
  } catch {
    return fail('Scegli il giorno e l’ora', 'invalid')
  }
  if (at.getTime() < now.getTime() - 60_000) return fail('L’orario scelto è già passato', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const c = await getCampaign(tx, ctx.accountId, campaignId)
    if (!c) return fail('Campagna non trovata', 'not_found')
    if (c.automationId) return fail('Un’uscita della newsletter non si invia: si approva, e parte alla sua ora', 'conflict')
    if (c.status !== 'draft') return fail('La campagna è già stata inviata o programmata', 'conflict')
    if (fingerprint(c) !== s.f) return fail('La campagna è cambiata dopo il riepilogo: rivedilo prima di inviare', 'invalid')
    if (s.n === 0) return fail('Nessuno riceverebbe questa campagna: cambia il pubblico', 'invalid')
    const over = await checkLimit(ctx.accountId, 'emailsMonth', s.n)
    if (over) return over
    const [settings] = await tx.select({ suspendedAt: emailSettings.suspendedAt }).from(emailSettings).where(eq(emailSettings.accountId, ctx.accountId))
    if (settings?.suspendedAt) return fail('Invii sospesi per troppe segnalazioni di spam: contatta l’assistenza', 'forbidden')
    await tx
      .update(campaigns)
      .set({ status: 'scheduled', scheduledAt: at, sentBy: ctx.userId, sendError: null, updatedAt: now })
      .where(eq(campaigns.id, campaignId))
    return ok({ scheduledAt: at })
  })
}

/** A scheduled campaign goes back to draft (nothing has left yet). */
export async function cancelScheduledFor(ctx: ServiceCtx, campaignId: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'campaigns', 'send')
  if (denied) return denied
  const rows = await withUserDb(ctx.userId, tx =>
    tx
      .update(campaigns)
      .set({ status: 'draft', scheduledAt: null, updatedAt: new Date() })
      .where(and(eq(campaigns.accountId, ctx.accountId), eq(campaigns.id, campaignId), eq(campaigns.status, 'scheduled'), isNull(campaigns.automationId)))
      .returning({ id: campaigns.id }),
  )
  return rows.length ? ok(null) : fail('Si annulla solo una campagna programmata che non è ancora partita', 'conflict')
}

/**
 * Worker: due campaigns become "sending" and get one queue row per person, all in one transaction
 * (a restart in the middle leaves the campaign "scheduled", and the next turn does it again from the start).
 * Campaigns with nothing left in the queue become "sent".
 */
/** One due campaign: "sending" and one queue row per person, in one transaction. */
async function materialize(d: { id: string; accountId: string; lists: string[] }, now: Date): Promise<void> {
  if (d.lists.length > 0) await syncLinkedLists(d.accountId)
  await withMailDb(d.accountId, async tx => {
    const [c] = await tx
      .update(campaigns)
      .set({ status: 'sending', sendError: null, updatedAt: now })
      .where(and(eq(campaigns.id, d.id), eq(campaigns.status, 'scheduled')))
      .returning()
    if (!c) return
    const { recipients } = await resolveAudience(tx, d.accountId, c.audience, now)
    // The plan limit counts when it leaves, also for a campaign scheduled before a change to Base (plan tappa 8, Task 6).
    const room = await roomFor(d.accountId, 'emailsMonth')
    if (room.left !== null && recipients.length > room.left) throw new Error(`Non è partita: ${limitMessage(room, recipients.length)}`)
    for (let i = 0; i < recipients.length; i += CHUNK) {
      await tx
        .insert(emailMessages)
        .values(
          recipients.slice(i, i + CHUNK).map(r => ({
            accountId: d.accountId,
            campaignId: c.id,
            contactId: r.contactId,
            toEmail: r.email,
            kind: 'campaign' as const,
            subject: c.subject,
            via: r.via,
            queuedAt: now,
          })),
        )
        .onConflictDoNothing()
    }
  })
}

export async function processDueCampaigns(now: Date): Promise<void> {
  // A campaign due while the account is in read-only does not leave later by surprise: it goes back to draft (plan tappa 8, Task 5).
  await adminDb
    .update(campaigns)
    .set({ status: 'draft', scheduledAt: null, sendError: 'Non è partita: il CRM era in sola lettura. Riprogrammala quando vuoi.', updatedAt: now })
    .where(
      and(
        eq(campaigns.status, 'scheduled'),
        sql`${campaigns.scheduledAt} <= ${now.toISOString()}::timestamptz`,
        sql`not public.account_writable(${campaigns.accountId})`,
      ),
    )
  const due = await adminDb
    .select({ id: campaigns.id, accountId: campaigns.accountId, lists: sql<string[]>`${campaigns.audience}->'lists'` })
    .from(campaigns)
    .where(and(eq(campaigns.status, 'scheduled'), sql`${campaigns.scheduledAt} <= ${now.toISOString()}::timestamptz`))
  for (const d of due) {
    try {
      await materialize(d, now)
    } catch (e) {
      // One campaign that cannot be resolved (a segment broken by a deleted field…) must not stop the others:
      // it goes back to draft with the reason, and the business sees it on the campaign page.
      const reason = (e instanceof Error ? e.message : String(e)).slice(0, 500)
      console.error(`[email] campagna ${d.id} non partita: ${reason}`)
      await withMailDb(d.accountId, tx =>
        tx
          .update(campaigns)
          .set({ status: 'draft', scheduledAt: null, sendError: reason, updatedAt: now })
          .where(and(eq(campaigns.id, d.id), eq(campaigns.status, 'scheduled'))),
      )
    }
  }

  const sending = await adminDb.select({ id: campaigns.id, accountId: campaigns.accountId }).from(campaigns).where(eq(campaigns.status, 'sending'))
  for (const s of sending) {
    await withMailDb(s.accountId, async tx => {
      const [{ n }] = await tx
        .select({ n: count() })
        .from(emailMessages)
        .where(and(eq(emailMessages.campaignId, s.id), inArray(emailMessages.status, ['queued', 'sending'])))
      if (n === 0)
        await tx
          .update(campaigns)
          .set({ status: 'sent', sentAt: now, updatedAt: now })
          .where(and(eq(campaigns.id, s.id), eq(campaigns.status, 'sending')))
    })
  }
}
