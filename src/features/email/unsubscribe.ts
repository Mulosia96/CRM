import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import { and, eq, inArray, isNull, ne, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withMailDb, type Tx } from '@/db/client'
import { accounts, automationEnrollments, campaigns, emailMessages, forms, listSubscriptions, mailingLists, quotes } from '@/db/schema'
import { quoteNumber } from '@/features/sales/quotes'
import { exitAllAutomations, UNSUBSCRIBED } from '@/features/automations/exit'
import { currentConsentStatus, DEFAULT_NOTICE, recordConsent } from '@/features/gdpr/consents'
import { recordTimeline } from '@/features/timeline/service'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { readToken, signToken, type TokenPayload } from './tokens'

/** Message and account of a valid token of the given purpose (the account is looked up by system, then RLS applies). */
async function messageFor(token: string, purpose: TokenPayload['p']): Promise<{ id: string; accountId: string; link?: number } | null> {
  const p = readToken(token)
  if (!p || p.p !== purpose) return null
  const [m] = await adminDb.select({ accountId: emailMessages.accountId }).from(emailMessages).where(eq(emailMessages.id, p.m))
  return m ? { id: p.m, accountId: m.accountId, link: p.l } : null
}

/** Open pixel: the first time it is loaded. */
export async function trackOpen(token: string): Promise<void> {
  const m = await messageFor(token, 'o')
  if (!m) return
  await withMailDb(m.accountId, async tx => {
    const [first] = await tx
      .update(emailMessages)
      .set({ openedAt: new Date() })
      .where(and(eq(emailMessages.id, m.id), isNull(emailMessages.openedAt)))
      .returning({ kind: emailMessages.kind, quoteId: emailMessages.quoteId })
    // The first opening of a quote is told in the history of the deal and of the customer.
    if (first?.kind === 'quote' && first.quoteId) {
      const [q] = await tx
        .select({
          dealId: quotes.dealId,
          contactId: quotes.contactId,
          companyId: quotes.companyId,
          year: quotes.year,
          number: quotes.number,
          version: quotes.version,
        })
        .from(quotes)
        .where(eq(quotes.id, first.quoteId))
      if (!q) return
      const number = quoteNumber(q)
      const targets = [
        q.dealId && { entityType: 'deal' as const, entityId: q.dealId },
        q.contactId && { entityType: 'contact' as const, entityId: q.contactId },
        q.companyId && { entityType: 'company' as const, entityId: q.companyId },
      ].filter(t => !!t)
      for (const t of targets)
        await recordTimeline(tx, { accountId: m.accountId, ...t, kind: 'quote', actorUserId: null, data: { op: 'opened', number, quoteId: first.quoteId } })
    }
  })
}

/** Click: the link of that email at that position, or null (never a free redirect). */
export async function trackClick(token: string): Promise<string | null> {
  const m = await messageFor(token, 'c')
  if (!m || m.link === undefined) return null
  return withMailDb(m.accountId, async tx => {
    const [row] = await tx.select({ links: emailMessages.links }).from(emailMessages).where(eq(emailMessages.id, m.id))
    const url = row?.links[m.link!]
    if (!url) return null
    const now = new Date()
    await tx
      .update(emailMessages)
      .set({
        clicks: sql`${emailMessages.clicks} + 1`,
        lastClickAt: now,
        firstClickAt: sql`coalesce(${emailMessages.firstClickAt}, ${now.toISOString()}::timestamptz)`,
      })
      .where(eq(emailMessages.id, m.id))
    return url
  })
}

export type UnsubscribeOptions = {
  business: string
  /** A test email has no person behind it. */
  isTest: boolean
  lists: { id: string; name: string; subscribed: boolean }[]
  generalConsent: boolean
}

/** What the unsubscribe page shows: the lists of the person in that business and the general consent. */
export async function unsubscribeOptions(token: string): Promise<UnsubscribeOptions | null> {
  const m = await messageFor(token, 'u')
  if (!m) return null
  return withMailDb(m.accountId, async tx => {
    const [msg] = await tx.select({ contactId: emailMessages.contactId }).from(emailMessages).where(eq(emailMessages.id, m.id))
    const [account] = await tx.select({ name: accounts.name }).from(accounts).where(eq(accounts.id, m.accountId))
    if (!msg?.contactId) return { business: account.name, isTest: true, lists: [], generalConsent: false }
    const lists = await tx
      .select({ id: mailingLists.id, name: mailingLists.name, status: listSubscriptions.status })
      .from(listSubscriptions)
      .innerJoin(mailingLists, eq(mailingLists.id, listSubscriptions.listId))
      .where(and(eq(listSubscriptions.contactId, msg.contactId), ne(listSubscriptions.status, 'pending')))
      .orderBy(mailingLists.name)
    return {
      business: account.name,
      isTest: false,
      lists: lists.map(l => ({ id: l.id, name: l.name, subscribed: l.status === 'subscribed' })),
      generalConsent: (await currentConsentStatus(tx, m.accountId, msg.contactId, 'email_marketing')) === 'granted',
    }
  })
}

/** Leaves the chosen lists; 'all' also takes away the general consent to promotional emails. */
export async function applyUnsubscribe(token: string, choice: { lists: string[] } | 'all'): Promise<ActionResult<null>> {
  const m = await messageFor(token, 'u')
  if (!m) return fail('Il link non è valido', 'not_found')
  await withMailDb(m.accountId, async tx => {
    const [msg] = await tx.select({ contactId: emailMessages.contactId, kind: emailMessages.kind }).from(emailMessages).where(eq(emailMessages.id, m.id))
    if (!msg?.contactId) return
    await leave(tx, m.accountId, msg.contactId, choice)
    // From an email of an automation, or from every promotional email: out of all the automations of the business.
    if (msg.kind === 'automation' || choice === 'all') await exitAllAutomations(tx, m.accountId, msg.contactId, UNSUBSCRIBED)
    await tx
      .update(emailMessages)
      .set({ unsubscribedAt: new Date() })
      .where(and(eq(emailMessages.id, m.id), isNull(emailMessages.unsubscribedAt)))
  })
  return ok(null)
}

/** "Annulla iscrizione" of Gmail and Yahoo (RFC 8058): the lists of the campaign, or every promotional email if the person was reached through a segment. */
export async function oneClickUnsubscribe(token: string): Promise<ActionResult<null>> {
  const m = await messageFor(token, 'u')
  if (!m) return fail('Il link non è valido', 'not_found')
  const lists = await withMailDb(m.accountId, async tx => {
    const [row] = await tx
      .select({ audience: campaigns.audience, via: emailMessages.via, kind: emailMessages.kind, startList: automationEnrollments.listId })
      .from(emailMessages)
      .leftJoin(campaigns, eq(campaigns.id, emailMessages.campaignId))
      .leftJoin(automationEnrollments, eq(automationEnrollments.id, emailMessages.enrollmentId))
      .where(eq(emailMessages.id, m.id))
    // An automation that started from a list: leaving that list; any other automation: the general consent.
    if (row?.kind === 'automation') return row.startList ? [row.startList] : []
    // Reached only through a segment: leaving the lists would change nothing, so the general consent goes.
    return row?.via === 'segment' ? [] : (row?.audience?.lists ?? [])
  })
  return applyUnsubscribe(token, lists.length > 0 ? { lists } : 'all')
}

async function leave(tx: Tx, accountId: string, contactId: string, choice: { lists: string[] } | 'all') {
  const now = new Date()
  const listFilter = choice === 'all' ? undefined : choice.lists.length > 0 ? inArray(listSubscriptions.listId, choice.lists) : sql`false`
  const left = await tx
    .update(listSubscriptions)
    .set({ status: 'unsubscribed', unsubscribedAt: now, confirmTokenHash: null })
    .where(and(eq(listSubscriptions.contactId, contactId), ne(listSubscriptions.status, 'unsubscribed'), listFilter))
    .returning({ listId: listSubscriptions.listId })
  if (left.length > 0) {
    const names = await tx
      .select({ id: mailingLists.id, name: mailingLists.name })
      .from(mailingLists)
      .where(
        inArray(
          mailingLists.id,
          left.map(l => l.listId),
        ),
      )
    for (const l of names) {
      await recordTimeline(tx, {
        accountId,
        entityType: 'contact',
        entityId: contactId,
        kind: 'list_unsubscribed',
        actorUserId: null,
        data: { listId: l.id, listName: l.name, source: 'Link nell’email' },
      })
    }
  }
  if (choice === 'all' && (await currentConsentStatus(tx, accountId, contactId, 'email_marketing')) !== 'revoked') {
    await recordConsent(tx, { accountId, userId: null }, contactId, 'email_marketing', 'revoked', 'Disiscrizione dall’email', DEFAULT_NOTICE.email_marketing)
  }
}

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex')

/** A fresh confirmation link: store `hash` on the subscription, send `token(subscriptionId)` by email. */
export function confirmToken(): { hash: string; token: (subscriptionId: string) => string } {
  const nonce = randomBytes(16).toString('base64url')
  return { hash: sha256(nonce), token: subscriptionId => signToken({ m: `${subscriptionId}:${nonce}`, p: 'k' }) }
}

/** The click on "Conferma l'iscrizione": the subscription becomes active and the consent is recorded with the form's text. */
export async function confirmSubscription(token: string): Promise<ActionResult<{ list: string; already: boolean }>> {
  const p = readToken(token)
  const [subscriptionId, nonce] = p?.p === 'k' ? p.m.split(':') : []
  if (!subscriptionId || !nonce) return fail('Il link non è valido', 'not_found')
  const [found] = await adminDb.select({ accountId: listSubscriptions.accountId }).from(listSubscriptions).where(eq(listSubscriptions.id, subscriptionId))
  if (!found) return fail('Il link non è valido', 'not_found')
  return withMailDb(found.accountId, async tx => {
    const [sub] = await tx
      .select({ sub: listSubscriptions, list: mailingLists.name, form: forms })
      .from(listSubscriptions)
      .innerJoin(mailingLists, eq(mailingLists.id, listSubscriptions.listId))
      .leftJoin(forms, eq(forms.id, listSubscriptions.formId))
      .where(eq(listSubscriptions.id, subscriptionId))
    if (!sub) return fail('Il link non è valido', 'not_found')
    if (sub.sub.status === 'subscribed') return ok({ list: sub.list, already: true })
    if (sub.sub.status !== 'pending' || sub.sub.confirmTokenHash !== sha256(nonce))
      return fail('Il link non è più valido: iscriviti di nuovo dal modulo', 'invalid')
    await tx
      .update(listSubscriptions)
      .set({ status: 'subscribed', subscribedAt: new Date(), unsubscribedAt: null, confirmTokenHash: null })
      .where(eq(listSubscriptions.id, subscriptionId))
    await recordConsent(
      tx,
      { accountId: found.accountId, userId: null },
      sub.sub.contactId,
      'email_marketing',
      'granted',
      sub.form ? `Modulo: ${sub.form.name}` : 'Conferma dell’iscrizione',
      sub.form?.consentText || DEFAULT_NOTICE.email_marketing,
    )
    await recordTimeline(tx, {
      accountId: found.accountId,
      entityType: 'contact',
      entityId: sub.sub.contactId,
      kind: 'list_subscribed',
      actorUserId: null,
      data: { listId: sub.sub.listId, listName: sub.list, source: 'Conferma dal modulo' },
    })
    return ok({ list: sub.list, already: false })
  })
}
