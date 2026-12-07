import 'server-only'
import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb, type Tx } from '@/db/client'
import {
  accounts,
  automationEmails,
  automations,
  contacts,
  customFieldDefs,
  forms,
  growthSettings,
  marketStudies,
  referralCodes,
  referrals,
  tags,
  type MarketAreaLevel,
  type WeeklyPosts,
} from '@/db/schema'
import { templateBlocks, withEmailIds } from '@/features/automations/templates'
import { accountWritable } from '@/features/billing/writable'
import { can, requirePermission } from '@/features/members/permissions'
import { createFormFor } from '@/features/sites/forms'
import { SOCIAL_CHANNELS } from '@/features/social/channels'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { AREA_LEVELS, OSM_TAG, SECTORS } from './market'
import { ANALYSIS_TEMPLATE, FORM_NAME, LEAD_FIELDS, LEAD_TAG, SUCCESS_MESSAGE, THANK_YOU, consentText } from './texts'
import { makeCode } from './referral-code'

// Farsi trovare (tappa 17): the services behind the page. The part is switched on from Simone's panel (choice 1A).

export async function growthOn(tx: Tx, accountId: string): Promise<boolean> {
  const [a] = await tx.select({ modules: accounts.modules }).from(accounts).where(eq(accounts.id, accountId))
  return !!a?.modules.growth
}

async function guardWrite(ctx: ServiceCtx, area: 'settings' | 'contacts' = 'settings'): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, area, 'edit')
  if (denied) return denied
  if (!(await accountWritable(ctx.accountId))) return fail('Il CRM è in sola lettura', 'forbidden')
  const on = await withUserDb(ctx.userId, tx => growthOn(tx, ctx.accountId))
  if (!on) return fail('La parte "Farsi trovare" non è attiva per questa attività', 'forbidden')
  return ok(null)
}

// --- Settings --------------------------------------------------------------------------------------------------------

export const DEFAULT_WEEKLY: WeeklyPosts = { on: false, channels: ['instagram', 'facebook'], days: [2, 4], time: '12:30', link: null }

export type GrowthSettingsRow = { weekly: WeeklyPosts; formId: string | null; lastWeek: string | null }

export async function getGrowthSettings(tx: Tx, accountId: string): Promise<GrowthSettingsRow> {
  const [s] = await tx
    .select({ weekly: growthSettings.weekly, formId: growthSettings.formId, lastWeek: growthSettings.lastWeek })
    .from(growthSettings)
    .where(eq(growthSettings.accountId, accountId))
  return s ?? { weekly: DEFAULT_WEEKLY, formId: null, lastWeek: null }
}

const weeklyInput = z.object({
  on: z.boolean(),
  channels: z.array(z.enum(SOCIAL_CHANNELS)).min(1, 'Scegli almeno un canale').max(SOCIAL_CHANNELS.length),
  days: z.array(z.number().int().min(1).max(7)).min(1, 'Scegli almeno un giorno').max(2, 'Al massimo due giorni: due post a settimana'),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Ora non valida'),
  link: z
    .string()
    .trim()
    .max(500)
    .refine(v => v === '' || /^https:\/\/\S+$/.test(v), 'Il link deve iniziare con https://')
    .transform(v => v || null),
})

export async function saveWeeklyFor(ctx: ServiceCtx, input: z.input<typeof weeklyInput>): Promise<ActionResult<null>> {
  const g = await guardWrite(ctx)
  if (!g.ok) return g
  const p = weeklyInput.safeParse(input)
  if (!p.success) return fail(p.error.issues[0]?.message ?? 'Dati non validi', 'invalid')
  // Programming posts is a "send" of the social area (tappa 16): who cannot do it cannot switch this on.
  if (p.data.on && !can(ctx.role, 'social', 'send')) return fail('Per programmare i post serve il permesso di pubblicare sui social', 'forbidden')
  await withUserDb(ctx.userId, tx =>
    tx
      .insert(growthSettings)
      .values({ accountId: ctx.accountId, weekly: p.data })
      .onConflictDoUpdate({ target: growthSettings.accountId, set: { weekly: p.data, updatedAt: new Date() } }),
  )
  return ok(null)
}

// --- Task 1: the link with the free analysis of the site ------------------------------------------------------------

export type LinkState = {
  formId: string | null
  privacyUrl: string | null
  automationId: string | null
  fieldsReady: boolean
  lastRequestAt: Date | null
  requests30: number
}

export async function linkState(tx: Tx, accountId: string): Promise<LinkState> {
  const s = await getGrowthSettings(tx, accountId)
  const [form] = s.formId
    ? await tx
        .select({ id: forms.id, privacyUrl: forms.privacyUrl })
        .from(forms)
        .where(and(eq(forms.accountId, accountId), eq(forms.id, s.formId)))
    : []
  const [auto] = await tx
    .select({ id: automations.id })
    .from(automations)
    .where(and(eq(automations.accountId, accountId), eq(automations.templateKey, ANALYSIS_TEMPLATE.key)))
    .orderBy(desc(automations.createdAt))
    .limit(1)
  const defs = await tx
    .select({ key: customFieldDefs.key })
    .from(customFieldDefs)
    .where(
      and(
        eq(customFieldDefs.accountId, accountId),
        eq(customFieldDefs.objectType, 'contact'),
        inArray(
          customFieldDefs.key,
          LEAD_FIELDS.map(f => f.key),
        ),
      ),
    )
  let lastRequestAt: Date | null = null
  let requests30 = 0
  if (form) {
    const [r] = (await tx.execute(sql`
      select max(occurred_at) as last, count(*) filter (where occurred_at > now() - interval '30 days')::int as n
      from timeline_events where account_id = ${accountId} and kind = 'form' and data->>'formId' = ${form.id}`)) as unknown as {
      last: string | null
      n: number
    }[]
    lastRequestAt = r?.last ? new Date(r.last) : null
    requests30 = r?.n ?? 0
  }
  return {
    formId: form?.id ?? null,
    privacyUrl: form?.privacyUrl ?? null,
    automationId: auto?.id ?? null,
    fieldsReady: defs.length === LEAD_FIELDS.length,
    lastRequestAt,
    requests30,
  }
}

/**
 * "Prepara il collegamento": custom fields, tag, form and the automation of the tips, each only if missing (can be
 * pressed again without making copies). The automation is left switched off: the owner reads the emails and turns it on.
 */
export async function prepareLinkFor(ctx: ServiceCtx, input: { privacyUrl: string }): Promise<ActionResult<{ formId: string; automationId: string }>> {
  const g = await guardWrite(ctx)
  if (!g.ok) return g
  const privacyUrl = input.privacyUrl.trim()
  if (!/^https:\/\/\S+$/.test(privacyUrl) || privacyUrl.length > 500)
    return fail('Scrivi l’indirizzo della tua informativa privacy (inizia con https://)', 'invalid')
  for (const [area, action] of [
    ['sites', 'edit'],
    ['automations', 'edit'],
  ] as const) {
    const denied = requirePermission(ctx, area, action)
    if (denied) return denied
  }
  const pre = await withUserDb(ctx.userId, async tx => {
    // Custom fields with fixed keys (the site sends them by key).
    const [{ next }] = await tx
      .select({ next: sql<number>`coalesce(max(${customFieldDefs.position}), -1) + 1` })
      .from(customFieldDefs)
      .where(and(eq(customFieldDefs.accountId, ctx.accountId), eq(customFieldDefs.objectType, 'contact')))
    await tx
      .insert(customFieldDefs)
      .values(
        LEAD_FIELDS.map((f, i) => ({
          accountId: ctx.accountId,
          objectType: 'contact' as const,
          key: f.key,
          label: f.label,
          type: f.type,
          options: [],
          position: next + i,
        })),
      )
      .onConflictDoNothing()
    let [tag] = await tx
      .select({ id: tags.id })
      .from(tags)
      .where(and(eq(tags.accountId, ctx.accountId), sql`lower(${tags.name}) = lower(${LEAD_TAG})`))
    if (!tag) [tag] = await tx.insert(tags).values({ accountId: ctx.accountId, name: LEAD_TAG, color: 'violet' }).returning({ id: tags.id })
    const s = await getGrowthSettings(tx, ctx.accountId)
    const state = await linkState(tx, ctx.accountId)
    const [owner] = (await tx.execute(sql`
      select m.user_id from memberships m join roles r on r.id = m.role_id
      where m.account_id = ${ctx.accountId} and r.preset = 'titolare' order by m.created_at limit 1`)) as unknown as { user_id: string }[]
    const [acc] = await tx.select({ modules: accounts.modules }).from(accounts).where(eq(accounts.id, ctx.accountId))
    return { tagId: tag.id, settings: s, state, ownerId: owner?.user_id ?? ctx.userId, sales: !!acc?.modules.sales }
  })

  let formId = pre.state.formId
  if (!formId) {
    const created = await createFormFor(ctx, {
      name: FORM_NAME,
      items: [
        { key: 'name', label: 'Nome', required: true },
        { key: 'email', label: 'Email', required: true },
        { key: 'phone', label: 'Telefono', required: false },
        { key: 'company', label: 'Attività', required: false },
        { key: 'message', label: 'Richiesta', required: false },
        ...LEAD_FIELDS.map(f => ({ key: `custom:${f.key}`, label: f.label, required: false })),
      ],
      requireConsentEmail: false,
      consentText: consentText(),
      privacyUrl,
      tagId: pre.tagId,
      successMessage: SUCCESS_MESSAGE,
      actions: {
        task: { title: 'Prepara la bozza per {{nome}}', assignedUserId: pre.ownerId, inDays: 2 },
        thankYou: THANK_YOU,
        ...(pre.sales ? { createDeal: true } : {}),
      },
    })
    if (!created.ok) return created
    formId = created.data.id
  }

  const automationId =
    pre.state.automationId ??
    (await withUserDb(ctx.userId, async tx => {
      const t = ANALYSIS_TEMPLATE
      const [a] = await tx
        .insert(automations)
        .values({
          accountId: ctx.accountId,
          name: t.name,
          kind: 'sequence',
          trigger: { type: 'form_submitted', formId },
          reentry: 'never',
          templateKey: t.key,
          createdBy: ctx.userId,
        })
        .returning({ id: automations.id })
      const ids: Record<string, string> = {}
      for (const e of t.emails) {
        const [row] = await tx
          .insert(automationEmails)
          .values({ accountId: ctx.accountId, automationId: a.id, name: e.name, subject: e.subject, preheader: null, blocks: templateBlocks(e) })
          .returning({ id: automationEmails.id })
        ids[e.key] = row.id
      }
      await tx
        .update(automations)
        .set({ steps: withEmailIds(t.steps, ids) })
        .where(eq(automations.id, a.id))
      return a.id
    }))

  await withUserDb(ctx.userId, tx =>
    tx
      .insert(growthSettings)
      .values({ accountId: ctx.accountId, formId })
      .onConflictDoUpdate({ target: growthSettings.accountId, set: { formId, updatedAt: new Date() } }),
  )
  return ok({ formId: formId!, automationId })
}

// --- Task 2: market studies ------------------------------------------------------------------------------------------

const studyInput = z.object({
  sector: z.string().refine(s => s === 'tag' || s in SECTORS, 'Scegli un settore'),
  osmTag: z
    .string()
    .trim()
    .max(82)
    .nullish()
    .transform(v => v || null),
  area: z.string().trim().min(2, 'Scrivi la zona').max(80),
  areaLevel: z.enum(Object.keys(AREA_LEVELS) as [MarketAreaLevel, ...MarketAreaLevel[]]),
})

/** At most 20 studies a day per account: OpenStreetMap is a free service shared by everybody. */
export const STUDIES_PER_DAY = 20

export async function requestStudyFor(ctx: ServiceCtx, input: z.input<typeof studyInput>): Promise<ActionResult<{ id: string }>> {
  const g = await guardWrite(ctx)
  if (!g.ok) return g
  const p = studyInput.safeParse(input)
  if (!p.success) return fail(p.error.issues[0]?.message ?? 'Dati non validi', 'invalid')
  if (p.data.sector === 'tag' && !OSM_TAG.test(p.data.osmTag ?? '')) return fail('Scrivi il filtro come chiave=valore, per esempio shop=bakery', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const [{ n }] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(marketStudies)
      .where(and(eq(marketStudies.accountId, ctx.accountId), sql`${marketStudies.createdAt} > now() - interval '1 day'`))
    if (n >= STUDIES_PER_DAY) return fail(`Al massimo ${STUDIES_PER_DAY} studi al giorno: riprova domani`, 'limit_reached')
    const [row] = await tx
      .insert(marketStudies)
      .values({
        accountId: ctx.accountId,
        sector: p.data.sector,
        osmTag: p.data.sector === 'tag' ? p.data.osmTag : null,
        area: p.data.area,
        areaLevel: p.data.areaLevel,
        requestedBy: ctx.userId,
      })
      .returning({ id: marketStudies.id })
    return ok({ id: row.id })
  })
}

export type StudyRow = typeof marketStudies.$inferSelect

export async function listStudies(tx: Tx, accountId: string): Promise<StudyRow[]> {
  return tx.select().from(marketStudies).where(eq(marketStudies.accountId, accountId)).orderBy(desc(marketStudies.createdAt)).limit(200)
}

export async function deleteStudyFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const g = await guardWrite(ctx)
  if (!g.ok) return g
  if (!z.uuid().safeParse(id).success) return fail('Studio non trovato', 'not_found')
  const rows = await withUserDb(ctx.userId, tx =>
    tx
      .delete(marketStudies)
      .where(and(eq(marketStudies.accountId, ctx.accountId), eq(marketStudies.id, id)))
      .returning({ id: marketStudies.id }),
  )
  return rows.length ? ok(null) : fail('Studio non trovato', 'not_found')
}

// --- Task 4: referrals -----------------------------------------------------------------------------------------------

/** The code of a person, created the first time it is asked. */
export async function referralCodeFor(ctx: ServiceCtx, contactId: string): Promise<ActionResult<{ code: string }>> {
  const g = await guardWrite(ctx, 'contacts')
  if (!g.ok) return g
  if (!z.uuid().safeParse(contactId).success) return fail('Contatto non trovato', 'not_found')
  return withUserDb(ctx.userId, async tx => {
    const [existing] = await tx
      .select({ code: referralCodes.code })
      .from(referralCodes)
      .where(and(eq(referralCodes.accountId, ctx.accountId), eq(referralCodes.contactId, contactId)))
    if (existing) return ok(existing)
    const [c] = await tx
      .select({ firstName: contacts.firstName })
      .from(contacts)
      .where(and(eq(contacts.accountId, ctx.accountId), eq(contacts.id, contactId), sql`${contacts.deletedAt} is null`))
    if (!c) return fail('Contatto non trovato', 'not_found')
    for (let i = 0; i < 5; i++) {
      const code = makeCode(c.firstName)
      const [row] = await tx
        .insert(referralCodes)
        .values({ accountId: ctx.accountId, contactId, code })
        .onConflictDoNothing()
        .returning({ code: referralCodes.code })
      if (row) return ok(row)
    }
    return fail('Non sono riuscito a creare il codice: riprova', 'conflict')
  })
}

export async function referralCodeOf(tx: Tx, accountId: string, contactId: string): Promise<string | null> {
  const [r] = await tx
    .select({ code: referralCodes.code })
    .from(referralCodes)
    .where(and(eq(referralCodes.accountId, accountId), eq(referralCodes.contactId, contactId)))
  return r?.code ?? null
}

export type ReferralRow = {
  id: string
  status: 'pending' | 'earned' | 'given'
  referrerId: string
  referrerName: string
  referrerEmail: string | null
  referredId: string
  referredName: string
  createdAt: Date
  earnedAt: Date | null
  givenAt: Date | null
}

export async function listReferrals(tx: Tx, accountId: string): Promise<ReferralRow[]> {
  return (await tx.execute(sql`
    select r.id, r.status, r.created_at as "createdAt", r.earned_at as "earnedAt", r.given_at as "givenAt",
      a.id as "referrerId", coalesce(nullif(trim(concat_ws(' ', a.first_name, a.last_name)), ''), a.email, 'Senza nome') as "referrerName",
      a.email as "referrerEmail",
      b.id as "referredId", coalesce(nullif(trim(concat_ws(' ', b.first_name, b.last_name)), ''), b.email, 'Senza nome') as "referredName"
    from referrals r join contacts a on a.id = r.referrer_contact_id join contacts b on b.id = r.referred_contact_id
    where r.account_id = ${accountId}
    order by case r.status when 'earned' then 0 when 'pending' then 1 else 2 end, r.created_at desc
    limit 500`)) as unknown as ReferralRow[]
}

export async function markGivenFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const g = await guardWrite(ctx, 'contacts')
  if (!g.ok) return g
  if (!z.uuid().safeParse(id).success) return fail('Regalo non trovato', 'not_found')
  const rows = await withUserDb(ctx.userId, tx =>
    tx
      .update(referrals)
      .set({ status: 'given', givenAt: new Date(), givenBy: ctx.userId })
      .where(and(eq(referrals.accountId, ctx.accountId), eq(referrals.id, id), eq(referrals.status, 'earned')))
      .returning({ id: referrals.id }),
  )
  return rows.length ? ok(null) : fail('Il regalo non è da dare', 'conflict')
}

export const CHANNEL_CHOICES = SOCIAL_CHANNELS
