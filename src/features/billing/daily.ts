import 'server-only'
import { aiUsageOfMany, TRIAL_AI_CREDITS } from '@/features/ai/credits'
import { and, eq, gte, isNull, lt, lte, or, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { automationRunsState, plans, subscriptions } from '@/db/schema'
import { recordAudit } from '@/features/audit/record'
import { addDays, romeDay, utcToRomeLocal } from '@/lib/rome-time'
import { romeMidnightAfter } from './apply'
import { deleteExpiredAccounts } from './deletion'
import { purgeHeld } from './held'
import { emailOwners } from './notify'
import type { LimitKind } from './limits'
import { effectiveLimits } from './status'
import { usageOfMany } from './usage'
import { membersOf, notify, pickRecipients } from '@/features/notifications/service'
import { withMailDb } from '@/db/client'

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
  await purgeHeld(now)
  await warnLimits(now)
  await warnDeletion(now)
  await deleteExpiredAccounts(now)
  return { warned, ended: ended.length }
}

const LIMIT_LABEL: Record<LimitKind | 'aiCredits', string> = { users: 'utenti', contacts: 'contatti', emailsMonth: 'email del mese', aiCredits: 'crediti IA del mese' }

/** A notice to the owner at 80% and at 100% of each limit, once per month and level (plan tappa 8, Task 6, Step 5). */
export async function warnLimits(now: Date): Promise<number> {
  const month = romeDay(now).slice(0, 7)
  const accounts = await adminDb
    .select({
      accountId: subscriptions.accountId,
      planKey: subscriptions.planKey,
      planName: plans.name,
      limits: plans.limits,
      custom: subscriptions.customLimits,
      status: subscriptions.status,
    })
    .from(subscriptions)
    .innerJoin(plans, eq(plans.key, subscriptions.planKey))
    .where(sql`public.account_writable(${subscriptions.accountId})`)
  // Counted for all accounts at once: the job stays quick with hundreds of accounts (Task 14).
  const [usages, ai] = await Promise.all([
    usageOfMany(
      accounts.map(a => a.accountId),
      now,
    ),
    aiUsageOfMany(
      accounts.map(a => a.accountId),
      now,
    ),
  ])
  let sent = 0
  for (const { accountId, planKey, planName, limits, custom, status } of accounts) {
    const effective = effectiveLimits(limits, custom)
    for (const kind of ['users', 'contacts', 'emailsMonth', 'aiCredits'] as const) {
      const used = kind === 'aiCredits' ? (ai.get(accountId)?.credits ?? 0) : usages.get(accountId)![kind]
      const room = { used, planKey, planName }
      const planLimit = effective[kind] ?? null
      const limit = kind === 'aiCredits' && status === 'trialing' && planLimit !== 0 ? Math.min(planLimit ?? TRIAL_AI_CREDITS, TRIAL_AI_CREDITS) : planLimit
      if (limit === null || limit === 0) continue
      const level = room.used >= limit ? 100 : room.used >= limit * 0.8 ? 80 : 0
      if (!level) continue
      // Once per month and level: the state row says which month it was last sent.
      const claimed = await adminDb
        .insert(automationRunsState)
        .values({ key: `limit:${accountId}:${kind}:${level}`, value: month, updatedAt: now })
        .onConflictDoUpdate({ target: automationRunsState.key, set: { value: month, updatedAt: now }, setWhere: sql`${automationRunsState.value} < ${month}` })
        .returning({ key: automationRunsState.key })
      if (claimed.length === 0) continue
      const owners = pickRecipients(await membersOf(accountId), { role: 'owner' })
      await withMailDb(accountId, tx =>
        notify(tx, {
          accountId,
          recipients: owners,
          title:
            level === 100
              ? `Hai raggiunto il limite di ${LIMIT_LABEL[kind]} del piano ${room.planName}`
              : `Sei all’80% del limite di ${LIMIT_LABEL[kind]} del piano ${room.planName}`,
          body: `${room.used.toLocaleString('it-IT')} di ${limit.toLocaleString('it-IT')}. ${room.planKey === 'base' ? 'Con il piano Pro hai più spazio.' : 'Per averne di più scrivi all’assistenza.'}`,
          href: '/impostazioni/abbonamento',
        }),
      )
      sent++
    }
  }
  return sent
}

const longDay = (d: Date) => d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Rome' })

/** 7 days and 1 day before a cancelled account is deleted, the owner is told to download everything (Task 7, Step 3). */
export async function warnDeletion(now: Date): Promise<number> {
  const today = romeDay(now)
  let sent = 0
  for (const n of [7, 1]) {
    const from = romeMidnightAfter(new Date(`${addDays(today, n)}T12:00:00Z`), 0)
    const to = romeMidnightAfter(from, 1)
    const rows = await adminDb
      .select({ accountId: subscriptions.accountId, deleteAfter: subscriptions.deleteAfter })
      .from(subscriptions)
      .where(and(eq(subscriptions.status, 'cancelled'), gte(subscriptions.deleteAfter, from), lt(subscriptions.deleteAfter, to)))
    for (const r of rows) {
      await emailOwners(r.accountId, {
        subject: n === 1 ? 'Domani si cancellano i dati del CRM' : `Tra ${n} giorni si cancellano i dati del CRM`,
        title: n === 1 ? 'Domani i dati del CRM si cancellano' : `I dati del CRM si cancellano il ${longDay(r.deleteAfter!)}`,
        text:
          'L’abbonamento è finito. Scarica adesso una copia completa dei tuoi dati da Impostazioni → Esporta tutti i dati: dopo la cancellazione non si possono più recuperare. ' +
          'Se vuoi continuare, riattiva l’abbonamento: riparti da dove eri.',
        button: { label: 'Scarica o riattiva', path: '/impostazioni/abbonamento' },
      })
      sent++
    }
  }
  return sent
}
