import 'server-only'
import { and, eq, gte, isNull, lt, lte, or, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { automationRunsState, subscriptions } from '@/db/schema'
import { recordAudit } from '@/features/audit/record'
import { addDays, romeDay, utcToRomeLocal } from '@/lib/rome-time'
import { romeMidnightAfter } from './apply'
import { emailOwners } from './notify'

// The daily work of the subscriptions (plan tappa 8, Task 5), once a day from 8:00 Rome time like the other daily
// jobs: the owner is told 3 days and 1 day before the trial ends; a trial over without a plan becomes read-only.

export const BILLING_HOUR = 8
const WARN_DAYS = [3, 1]

export async function maybeRunBillingDaily(now: Date): Promise<boolean> {
  if (Number(utcToRomeLocal(now).slice(11, 13)) < BILLING_HOUR) return false
  const today = romeDay(now)
  const claimed = await adminDb
    .insert(automationRunsState)
    .values({ key: 'billing_daily', value: today, updatedAt: now })
    .onConflictDoUpdate({ target: automationRunsState.key, set: { value: today, updatedAt: now }, setWhere: sql`${automationRunsState.value} < ${today}` })
    .returning({ key: automationRunsState.key })
  if (claimed.length === 0) return false
  await runBillingDaily(now)
  return true
}

export async function runBillingDaily(now: Date): Promise<{ warned: number; ended: number }> {
  const free = or(isNull(subscriptions.freeUntil), lte(subscriptions.freeUntil, now))
  // Trials that are over: read-only (account_writable already says so from midnight; this makes it visible and final).
  const ended = await adminDb.transaction(async tx => {
    const rows = await tx
      .update(subscriptions)
      .set({ status: 'read_only', updatedAt: now })
      .where(and(eq(subscriptions.status, 'trialing'), lte(subscriptions.trialEndsAt, now), free))
      .returning({ accountId: subscriptions.accountId })
    for (const e of rows)
      await recordAudit(tx, { accountId: e.accountId, actorUserId: null, action: 'plan_changed', details: { status: 'read_only', reason: 'trial_ended' } })
    return rows
  })
  for (const e of ended) {
    await emailOwners(e.accountId, {
      subject: 'La prova gratuita è finita',
      title: 'La prova gratuita del CRM è finita',
      text: 'Da oggi il CRM è in sola lettura: puoi vedere ed esportare tutti i tuoi dati. Per tornare a lavorare scegli un piano: riparti da dove eri.',
      button: { label: 'Scegli un piano', path: '/impostazioni/abbonamento' },
    })
  }

  // The trial ends at midnight Rome at the start of `trialEndsAt`'s day: N days left = it ends at the start of today+N.
  let warned = 0
  const today = romeDay(now)
  for (const n of WARN_DAYS) {
    const from = romeMidnightAfter(new Date(`${addDays(today, n)}T12:00:00Z`), 0)
    const to = romeMidnightAfter(from, 1)
    const rows = await adminDb
      .select({ accountId: subscriptions.accountId })
      .from(subscriptions)
      .where(and(eq(subscriptions.status, 'trialing'), gte(subscriptions.trialEndsAt, from), lt(subscriptions.trialEndsAt, to), free))
    for (const r of rows) {
      await emailOwners(r.accountId, {
        subject: n === 1 ? 'La prova gratuita finisce domani' : `La prova gratuita finisce tra ${n} giorni`,
        title: n === 1 ? 'Ultimo giorno di prova gratuita' : `Mancano ${n} giorni alla fine della prova`,
        text:
          'Per continuare a lavorare senza interruzioni scegli un piano: Base o Pro, mensile o annuale, con carta, PayPal o addebito sul conto. ' +
          'Se non scegli, il CRM passa in sola lettura: i dati restano e puoi sempre esportarli.',
        button: { label: 'Scegli un piano', path: '/impostazioni/abbonamento' },
      })
      warned++
    }
  }
  return { warned, ended: ended.length }
}
