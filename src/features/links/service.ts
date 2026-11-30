import 'server-only'
import { and, eq, inArray, sql } from 'drizzle-orm'
import type { Tx } from '@/db/client'
import { automations, campaigns, events, forms, mailingLists, segmentMembers, segments, tags } from '@/db/schema'
import type { Modules } from '@/features/accounts/modules'
import { can, type RoleGrant } from '@/features/members/permissions'

// Tutto collegato (plan tappa 10, Task 7): what uses a thing and what it uses, with links, for the "Collegato a"
// panels and for the warning before a delete. Every query runs as the user (RLS), so a role sees only the parts it
// may see; the automations come from automations_using (migration 0093), which tells the others only how many.

export type LinkItem = { label: string; href: string | null; note?: string }
export type LinkGroup = { title: string; items: LinkItem[] }
export type LinkKind = 'segment' | 'list' | 'tag' | 'campaign' | 'automation' | 'contact' | 'company'
export type LinkScope = { accountId: string; role: RoleGrant; modules: Modules }

const UUID_IN_TEXT = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi
const AUTOMATION_STATUS: Record<string, string> = { active: 'accesa', paused: 'in pausa', draft: 'bozza', off: 'spenta' }
const CAMPAIGN_STATUS: Record<string, string> = {
  draft: 'bozza',
  scheduled: 'programmata',
  sending: 'in invio',
  sent: 'inviata',
  cancelled: 'annullata',
  skipped: 'saltata',
}

export type AutomationUse = { usedId: string; id: string; name: string | null; status: string }

/** The automations that use any of `ids` (trigger, steps, branches, audience). Names only for who sees automations. */
export async function automationsUsing(tx: Tx, accountId: string, ids: string[]): Promise<AutomationUse[]> {
  if (ids.length === 0) return []
  const list = sql.join(
    ids.map(id => sql`${id}`),
    sql`, `,
  )
  const rows = await tx.execute<{ used_id: string; automation_id: string; name: string | null; status: string }>(
    sql`select used_id, automation_id, name, status from public.automations_using(${accountId}::uuid, array[${list}]::uuid[])`,
  )
  return [...rows].map(r => ({ usedId: r.used_id, id: r.automation_id, name: r.name, status: r.status }))
}

/** The active automations that use the thing: a segment or a list they use is not deleted. */
export async function activeAutomationsUsing(tx: Tx, accountId: string, id: string): Promise<AutomationUse[]> {
  return (await automationsUsing(tx, accountId, [id])).filter(a => a.status === 'active')
}

/** The message that stops a delete, or null. */
export function blockedByAutomations(active: AutomationUse[], what: string): string | null {
  if (active.length === 0) return null
  const named = active.filter(a => a.name).map(a => `“${a.name}”`)
  const which = named.length === active.length ? `dall’automazione accesa ${named.join(', ')}` : `da ${active.length === 1 ? 'un’automazione accesa' : `${active.length} automazioni accese`}`
  return `${what} è usato ${which}: spegnila o cambiala prima di eliminarlo.`
}

function automationGroup(rows: AutomationUse[]): LinkGroup | null {
  if (rows.length === 0) return null
  const seen = new Set<string>()
  const items: LinkItem[] = []
  for (const a of rows) {
    if (seen.has(a.id)) continue
    seen.add(a.id)
    items.push(a.name ? { label: a.name, href: `/automazioni/${a.id}`, note: AUTOMATION_STATUS[a.status] } : { label: 'Un’automazione', href: null, note: AUTOMATION_STATUS[a.status] })
  }
  return { title: 'Automazioni', items }
}

const campaignHref = (c: { id: string; status: string }) => (c.status === 'draft' ? `/campagne/${c.id}/modifica` : `/campagne/${c.id}`)

async function campaignsWith(tx: Tx, s: LinkScope, id: string): Promise<LinkGroup | null> {
  if (!s.modules.campaigns || !can(s.role, 'campaigns', 'view')) return null
  const rows = await tx
    .select({ id: campaigns.id, name: campaigns.name, status: campaigns.status })
    .from(campaigns)
    .where(and(eq(campaigns.accountId, s.accountId), sql`position(${id} in ${campaigns.audience}::text) > 0`))
    .orderBy(sql`${campaigns.createdAt} desc`)
    .limit(20)
  return rows.length ? { title: 'Campagne', items: rows.map(c => ({ label: c.name, href: campaignHref(c), note: CAMPAIGN_STATUS[c.status] })) } : null
}

async function formsWith(tx: Tx, s: LinkScope, column: typeof forms.listId | typeof forms.tagId, id: string): Promise<LinkGroup | null> {
  if (!can(s.role, 'sites', 'edit')) return null
  const rows = await tx
    .select({ name: forms.name })
    .from(forms)
    .where(and(eq(forms.accountId, s.accountId), eq(column, id)))
  return rows.length ? { title: 'Moduli del sito', items: rows.map(f => ({ label: f.name, href: '/contatti/moduli' })) } : null
}

async function segmentLinks(tx: Tx, s: LinkScope, id: string): Promise<LinkGroup[]> {
  const out: (LinkGroup | null)[] = []
  if (s.modules.campaigns && can(s.role, 'lists', 'view')) {
    const lists = await tx
      .select({ id: mailingLists.id, name: mailingLists.name })
      .from(mailingLists)
      .where(and(eq(mailingLists.accountId, s.accountId), eq(mailingLists.segmentId, id)))
    out.push(lists.length ? { title: 'Mailing list collegate', items: lists.map(l => ({ label: l.name, href: `/liste/${l.id}` })) } : null)
  }
  out.push(await campaignsWith(tx, s, id))
  out.push(automationGroup(await automationsUsing(tx, s.accountId, [id])))
  return out.filter(g => g !== null)
}

async function listLinks(tx: Tx, s: LinkScope, id: string): Promise<LinkGroup[]> {
  const out: (LinkGroup | null)[] = []
  if (can(s.role, 'segments', 'view')) {
    const [src] = await tx
      .select({ id: segments.id, name: segments.name })
      .from(mailingLists)
      .innerJoin(segments, eq(segments.id, mailingLists.segmentId))
      .where(and(eq(mailingLists.accountId, s.accountId), eq(mailingLists.id, id)))
    out.push(src ? { title: 'Segmento che la riempie', items: [{ label: src.name, href: `/segmenti/${src.id}` }] } : null)
  }
  out.push(await campaignsWith(tx, s, id))
  out.push(automationGroup(await automationsUsing(tx, s.accountId, [id])))
  if (s.modules.events && can(s.role, 'campaigns', 'view')) {
    const evs = await tx
      .select({ id: events.id, name: events.name })
      .from(events)
      .where(and(eq(events.accountId, s.accountId), eq(events.joinListId, id)))
    out.push(evs.length ? { title: 'Eventi (chi partecipa entra qui)', items: evs.map(e => ({ label: e.name, href: `/eventi/${e.id}` })) } : null)
  }
  out.push(await formsWith(tx, s, forms.listId, id))
  return out.filter(g => g !== null)
}

async function tagLinks(tx: Tx, s: LinkScope, id: string): Promise<LinkGroup[]> {
  const out = [automationGroup(await automationsUsing(tx, s.accountId, [id])), await formsWith(tx, s, forms.tagId, id)]
  return out.filter(g => g !== null)
}

/** The lists, segments, tags and forms named by an id inside a JSON document (an audience, a trigger, the steps). */
async function namedIn(tx: Tx, s: LinkScope, doc: unknown): Promise<LinkGroup[]> {
  const ids = [...new Set((JSON.stringify(doc ?? null).match(UUID_IN_TEXT) ?? []).map(i => i.toLowerCase()))]
  if (ids.length === 0) return []
  const out: LinkGroup[] = []
  if (can(s.role, 'lists', 'view') || can(s.role, 'campaigns', 'view')) {
    const rows = await tx
      .select({ id: mailingLists.id, name: mailingLists.name })
      .from(mailingLists)
      .where(and(eq(mailingLists.accountId, s.accountId), inArray(mailingLists.id, ids)))
    if (rows.length) out.push({ title: 'Mailing list', items: rows.map(r => ({ label: r.name, href: can(s.role, 'lists', 'view') ? `/liste/${r.id}` : null })) })
  }
  if (can(s.role, 'segments', 'view')) {
    const rows = await tx
      .select({ id: segments.id, name: segments.name })
      .from(segments)
      .where(and(eq(segments.accountId, s.accountId), inArray(segments.id, ids)))
    if (rows.length) out.push({ title: 'Segmenti', items: rows.map(r => ({ label: r.name, href: `/segmenti/${r.id}` })) })
  }
  const tagRows = await tx
    .select({ name: tags.name })
    .from(tags)
    .where(and(eq(tags.accountId, s.accountId), inArray(tags.id, ids)))
  if (tagRows.length) out.push({ title: 'Etichette', items: tagRows.map(t => ({ label: t.name, href: null })) })
  if (can(s.role, 'sites', 'edit')) {
    const formRows = await tx
      .select({ name: forms.name })
      .from(forms)
      .where(and(eq(forms.accountId, s.accountId), inArray(forms.id, ids)))
    if (formRows.length) out.push({ title: 'Moduli del sito', items: formRows.map(f => ({ label: f.name, href: '/contatti/moduli' })) })
  }
  return out
}

async function campaignLinks(tx: Tx, s: LinkScope, id: string): Promise<LinkGroup[]> {
  const [c] = await tx
    .select({ audience: campaigns.audience, eventId: campaigns.eventId, automationId: campaigns.automationId })
    .from(campaigns)
    .where(and(eq(campaigns.accountId, s.accountId), eq(campaigns.id, id)))
  if (!c) return []
  const out = await namedIn(tx, s, c.audience)
  if (c.eventId) {
    const [e] = await tx.select({ id: events.id, name: events.name }).from(events).where(eq(events.id, c.eventId))
    if (e) out.push({ title: 'Evento', items: [{ label: e.name, href: `/eventi/${e.id}` }] })
  }
  if (c.automationId && can(s.role, 'automations', 'view')) {
    const [a] = await tx.select({ id: automations.id, name: automations.name }).from(automations).where(eq(automations.id, c.automationId))
    if (a) out.push({ title: 'Automazione', items: [{ label: a.name, href: `/automazioni/${a.id}` }] })
  }
  return out
}

async function automationLinks(tx: Tx, s: LinkScope, id: string): Promise<LinkGroup[]> {
  const [a] = await tx
    .select({ trigger: automations.trigger, steps: automations.steps, schedule: automations.schedule })
    .from(automations)
    .where(and(eq(automations.accountId, s.accountId), eq(automations.id, id)))
  if (!a) return []
  return namedIn(tx, s, [a.trigger, a.steps, a.schedule])
}

/** The fixed segments a person or a company was put in by hand (the dynamic ones change by themselves). */
async function memberLinks(tx: Tx, s: LinkScope, kind: 'contact' | 'company', id: string): Promise<LinkGroup[]> {
  if (!can(s.role, 'segments', 'view')) return []
  const rows = await tx
    .select({ id: segments.id, name: segments.name })
    .from(segmentMembers)
    .innerJoin(segments, eq(segments.id, segmentMembers.segmentId))
    .where(and(eq(segmentMembers.accountId, s.accountId), eq(segmentMembers.entityId, id), eq(segments.objectType, kind)))
    .orderBy(segments.name)
  return rows.length ? [{ title: 'Segmenti fissi', items: rows.map(r => ({ label: r.name, href: `/segmenti/${r.id}` })) }] : []
}

/** What a thing is linked to, in groups with links (empty when it is used nowhere). */
export async function linksOf(tx: Tx, s: LinkScope, kind: LinkKind, id: string): Promise<LinkGroup[]> {
  switch (kind) {
    case 'segment':
      return segmentLinks(tx, s, id)
    case 'list':
      return listLinks(tx, s, id)
    case 'tag':
      return tagLinks(tx, s, id)
    case 'campaign':
      return campaignLinks(tx, s, id)
    case 'automation':
      return automationLinks(tx, s, id)
    case 'contact':
    case 'company':
      return memberLinks(tx, s, kind, id)
  }
}

/** One line per group, for the question before a delete: "Campagne: Saldi, Natale". */
export function usedInLines(groups: LinkGroup[]): string[] {
  return groups.map(g => `${g.title}: ${g.items.map(i => (i.note ? `${i.label} (${i.note})` : i.label)).join(', ')}`)
}

/** For the tag page: where each tag is used, in one pass (automations and forms). */
export async function tagUses(tx: Tx, s: LinkScope, tagIds: string[]): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {}
  for (const a of await automationsUsing(tx, s.accountId, tagIds)) (out[a.usedId] ??= []).push(a.name ? `automazione “${a.name}”` : 'un’automazione')
  if (can(s.role, 'sites', 'edit') && tagIds.length) {
    const rows = await tx
      .select({ tagId: forms.tagId, name: forms.name })
      .from(forms)
      .where(and(eq(forms.accountId, s.accountId), inArray(forms.tagId, tagIds)))
    for (const f of rows) if (f.tagId) (out[f.tagId] ??= []).push(`modulo “${f.name}”`)
  }
  return out
}

