import 'server-only'
import { and, count, eq, inArray, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withMailDb } from '@/db/client'
import { accounts, emailMessages, emailSettings, emailSuppressions } from '@/db/schema'
import { currentConsentStatus, DEFAULT_NOTICE, recordConsent } from '@/features/gdpr/consents'
import { suspensionAlertEmail } from './system-emails'

/** The SES event of a configuration set ("eventType"), or of an identity notification ("notificationType"). */
export type SesEvent = {
  eventType?: string
  notificationType?: string
  mail: { messageId: string }
  bounce?: { bounceType: 'Permanent' | 'Transient' | 'Undetermined'; bouncedRecipients: { emailAddress: string }[] }
  complaint?: { complainedRecipients: { emailAddress: string }[] }
}

const SUSPEND_AFTER_COMPLAINTS = 3
const SUSPEND_RATE = 0.003
const WINDOW_MS = 30 * 86_400_000

/** What happened to an email after it left: delivered, bounced (permanently: the address is blocked), reported as spam. */
export async function handleSesEvent(e: SesEvent): Promise<void> {
  const type = e.eventType ?? e.notificationType
  const [m] = await adminDb
    .select({ id: emailMessages.id, accountId: emailMessages.accountId, contactId: emailMessages.contactId, toEmail: emailMessages.toEmail })
    .from(emailMessages)
    .where(eq(emailMessages.providerId, e.mail?.messageId ?? ''))
  if (!m) return
  // Only the address this email went to: a notification never blocks or reports other people.
  const own = m.toEmail.trim().toLowerCase()
  const isOwn = (list: { emailAddress: string }[] | undefined) => (list ?? []).some(r => r.emailAddress.trim().toLowerCase() === own)

  if (type === 'Delivery') {
    await withMailDb(m.accountId, tx =>
      tx
        .update(emailMessages)
        .set({ status: 'delivered' })
        .where(and(eq(emailMessages.id, m.id), eq(emailMessages.status, 'sent'))),
    )
  } else if (type === 'Bounce' && e.bounce?.bounceType === 'Permanent' && isOwn(e.bounce.bouncedRecipients)) {
    await withMailDb(m.accountId, async tx => {
      await tx.update(emailMessages).set({ status: 'bounced' }).where(eq(emailMessages.id, m.id))
      await tx.insert(emailSuppressions).values({ email: own, reason: 'hard_bounce' }).onConflictDoNothing()
    })
  } else if (type === 'Complaint' && isOwn(e.complaint?.complainedRecipients)) {
    await withMailDb(m.accountId, async tx => {
      await tx.update(emailMessages).set({ status: 'complained' }).where(eq(emailMessages.id, m.id))
      if (m.contactId && (await currentConsentStatus(tx, m.accountId, m.contactId, 'email_marketing')) !== 'revoked') {
        await recordConsent(
          tx,
          { accountId: m.accountId, userId: null },
          m.contactId,
          'email_marketing',
          'revoked',
          'Segnalazione di spam',
          DEFAULT_NOTICE.email_marketing,
        )
      }
    })
    await checkSuspension(m.accountId)
  }
}

/**
 * Protects the reputation shared by all businesses (design §5.9): with at least 3 spam reports and a rate of 0.3%
 * on the campaign emails of the last 30 days, promotional sending stops and Simone is told, once.
 */
export async function checkSuspension(accountId: string, now = new Date()): Promise<boolean> {
  return withMailDb(accountId, async tx => {
    const [settings] = await tx.select({ suspendedAt: emailSettings.suspendedAt }).from(emailSettings).where(eq(emailSettings.accountId, accountId))
    if (settings?.suspendedAt) return true
    const since = new Date(now.getTime() - WINDOW_MS).toISOString()
    const window = and(eq(emailMessages.accountId, accountId), eq(emailMessages.kind, 'campaign'), sql`${emailMessages.sentAt} >= ${since}::timestamptz`)
    const [{ sent }] = await tx
      .select({ sent: count() })
      .from(emailMessages)
      .where(and(window, inArray(emailMessages.status, ['sent', 'delivered', 'bounced', 'complained'])))
    const [{ complaints }] = await tx
      .select({ complaints: count() })
      .from(emailMessages)
      .where(and(window, eq(emailMessages.status, 'complained')))
    if (complaints < SUSPEND_AFTER_COMPLAINTS || sent === 0 || complaints / sent < SUSPEND_RATE) return false

    const reason = `${complaints} segnalazioni di spam su ${sent} email negli ultimi 30 giorni`
    await tx
      .insert(emailSettings)
      .values({ accountId, suspendedAt: now, suspendedReason: reason })
      .onConflictDoUpdate({ target: emailSettings.accountId, set: { suspendedAt: now, suspendedReason: reason } })
    const admin = process.env.ADMIN_ALERT_EMAIL
    if (admin) {
      const [account] = await tx.select({ name: accounts.name }).from(accounts).where(eq(accounts.id, accountId))
      const content = suspensionAlertEmail({ business: account?.name ?? accountId, complaints, sent })
      await tx.insert(emailMessages).values({ accountId, toEmail: admin, kind: 'system', subject: content.subject, body: content })
    }
    return true
  })
}
