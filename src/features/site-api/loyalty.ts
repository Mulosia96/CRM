import 'server-only'
import { and, eq } from 'drizzle-orm'
import { withSiteDb } from '@/db/client'
import { loyaltyCards } from '@/db/schema'
import { getProgram } from '@/features/loyalty/program'
import type { LoyaltyProgram } from '@/features/loyalty/rules'
import { cardStatus, enrollTx, listRewards, setBirthdayTx, type CardStatus } from '@/features/loyalty/service'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { findOrCreatePerson, findPerson, siteCtx, SITE_SOURCE, type Site } from './contacts'
import { birthdayBody, enrollBody, firstIssue, loyaltyQuery } from './schemas'

export type SiteProgram = Pick<LoyaltyProgram, 'pointsPerEuro' | 'rounding' | 'welcomeBonus' | 'multipliers'> & {
  rewards: { id: string; name: string; cost: number }[]
  birthdayGift: { id: string; name: string } | null
  minDaysSinceSet: number
}

/** The rules a site shows to its visitors (points per euro, rewards, birthday gift). */
export async function siteProgram(site: Site): Promise<ActionResult<SiteProgram>> {
  return withSiteDb(site.accountId, async tx => {
    const p = await getProgram(tx, site.accountId)
    const rewards = (await listRewards(tx, site.accountId, { activeOnly: true })).map(r => ({ id: r.id, name: r.name, cost: r.cost }))
    const gift = rewards.find(r => r.id === p.birthday.rewardId)
    return ok({
      pointsPerEuro: p.pointsPerEuro,
      rounding: p.rounding,
      welcomeBonus: p.welcomeBonus,
      multipliers: p.multipliers,
      rewards,
      birthdayGift: gift ? { id: gift.id, name: gift.name } : null,
      minDaysSinceSet: p.birthday.minDaysSinceSet,
    })
  })
}

/**
 * What a site may show about a card. No birthday date, spending or order count: a site that
 * only asks for a phone number would show them to anyone who types that number.
 */
export type SiteCardStatus = Pick<CardStatus, 'points' | 'pendingPoints' | 'level' | 'birthdayState' | 'rewards'> & { enrolled: true; hasBirthday: boolean }

/**
 * Card of the person with that phone or email. Unknown and not enrolled give the same
 * answer, { enrolled: false }, so a site never reveals who is a customer.
 */
export async function siteLoyaltyStatus(site: Site, q: unknown): Promise<ActionResult<SiteCardStatus | { enrolled: false }>> {
  const parsed = loyaltyQuery.safeParse(q)
  if (!parsed.success) return fail(firstIssue(parsed.error), 'invalid')
  return withSiteDb(site.accountId, async tx => {
    const person = await findPerson(tx, site.accountId, parsed.data)
    if (!person) return ok({ enrolled: false as const })
    const status = await cardStatus(tx, site.accountId, person.id)
    if (!status.enrolled) return ok({ enrolled: false as const })
    return ok({
      enrolled: true as const,
      points: status.points,
      pendingPoints: status.pendingPoints,
      level: status.level,
      hasBirthday: !!status.birthday,
      birthdayState: status.birthdayState,
      rewards: status.rewards,
    })
  })
}

/** Enrolment from the site: the text the person accepted is stored with the consent. */
export async function siteEnroll(site: Site, body: unknown): Promise<ActionResult<{ contactId: string; enrolled: boolean; already: boolean }>> {
  const parsed = enrollBody.safeParse(body)
  if (!parsed.success) return fail(firstIssue(parsed.error), 'invalid')
  const { birthday, consentText, ...person } = parsed.data
  return withSiteDb(site.accountId, async tx => {
    const { contactId } = await findOrCreatePerson(tx, site, person)
    const r = await enrollTx(tx, siteCtx(site), contactId, 'sito', { birthday, consentSource: SITE_SOURCE, consentText })
    if (r === 'not_found') return fail('Persona non trovata', 'not_found')
    return ok({ contactId, enrolled: true, already: r === 'already' })
  })
}

/** Birthday (day and month) of an enrolled person, set once: changing it is up to the business. */
export async function siteSetBirthday(site: Site, body: unknown): Promise<ActionResult<null>> {
  const parsed = birthdayBody.safeParse(body)
  if (!parsed.success) return fail(firstIssue(parsed.error), 'invalid')
  return withSiteDb(site.accountId, async tx => {
    const person = await findPerson(tx, site.accountId, parsed.data)
    const [card] = person
      ? await tx
          .select({ id: loyaltyCards.contactId })
          .from(loyaltyCards)
          .where(and(eq(loyaltyCards.accountId, site.accountId), eq(loyaltyCards.contactId, person.id)))
      : []
    if (!person || !card) return fail('La persona non è iscritta alla raccolta punti', 'not_found')
    return setBirthdayTx(tx, siteCtx(site), person.id, parsed.data.birthday)
  })
}
