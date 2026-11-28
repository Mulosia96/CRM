import 'server-only'
import { and, asc, desc, eq, ilike, isNull, or, sql } from 'drizzle-orm'
import type { Tx } from '@/db/client'
import { automations, campaigns, companies, contacts, dashboards, events, mailingLists, orders, reports, segments, type Modules } from '@/db/schema'
import { companyTextMatch } from '@/features/companies/service'
import { contactTextMatch } from '@/features/contacts/service'
import { can, type RoleGrant } from '@/features/members/permissions'
import { formatDate, formatPhone, personName } from '@/lib/format'
import { formatEuro } from '@/lib/money'
import { escapeLike } from '@/lib/sql-helpers'

export type SearchResult = {
  type: 'contact' | 'company' | 'segment' | 'order' | 'campaign' | 'automation' | 'list' | 'event' | 'dashboard' | 'report'
  id: string
  title: string
  subtitle: string
  href: string
}

const PER_TYPE = 8
const ORDER_STATUS: Record<string, string> = { pending: 'da completare', completed: 'completato', cancelled: 'annullato' }

const AUTOMATION_STATUS = { draft: 'Bozza', active: 'Accesa', paused: 'In pausa', off: 'Spenta' } as const

/** Data results for the search bar: people, companies, segments, orders, campaigns, lists and events of the account, only the parts the role can see. */
export async function searchAll(
  tx: Tx,
  accountId: string,
  q: string,
  role: RoleGrant,
  modules?: Partial<Pick<Modules, 'campaigns' | 'events'>>,
): Promise<SearchResult[]> {
  const text = q.trim()
  if (text.length < 2) return []
  const pattern = '%' + escapeLike(text) + '%'
  const seesContacts = can(role, 'contacts', 'view')
  // Same rule as the menu and the orders pages.
  const seesOrders = can(role, 'orders', 'view')

  const seesCampaigns = (modules?.campaigns ?? true) && can(role, 'campaigns', 'view')
  const seesAutomations = (modules?.campaigns ?? true) && can(role, 'automations', 'view')
  const seesLists = (modules?.campaigns ?? true) && can(role, 'lists', 'view')
  const seesEvents = (modules?.events ?? true) && can(role, 'campaigns', 'view')

  const seesReports = can(role, 'reports', 'view')

  const [people, orgs, segs, ords, camps, autos, lists, evts, dash, reps] = await Promise.all([
    seesContacts
      ? tx
          .select({ id: contacts.id, firstName: contacts.firstName, lastName: contacts.lastName, email: contacts.email, phone: contacts.phone })
          .from(contacts)
          .where(and(eq(contacts.accountId, accountId), isNull(contacts.deletedAt), contactTextMatch(text)))
          .orderBy(asc(contacts.lastName), asc(contacts.firstName))
          .limit(PER_TYPE)
      : [],
    seesContacts
      ? tx
          .select({ id: companies.id, name: companies.name, vatNumber: companies.vatNumber, email: companies.email })
          .from(companies)
          .where(and(eq(companies.accountId, accountId), isNull(companies.deletedAt), companyTextMatch(text)))
          .orderBy(asc(companies.name))
          .limit(PER_TYPE)
      : [],
    can(role, 'segments', 'view')
      ? tx
          .select({ id: segments.id, name: segments.name, objectType: segments.objectType })
          .from(segments)
          .where(and(eq(segments.accountId, accountId), ilike(segments.name, pattern)))
          .orderBy(asc(segments.name))
          .limit(PER_TYPE)
      : [],
    seesOrders
      ? tx
          .select({
            id: orders.id,
            externalId: orders.externalId,
            status: orders.status,
            totalCents: orders.totalCents,
            orderedAt: orders.orderedAt,
            firstName: contacts.firstName,
            lastName: contacts.lastName,
            email: contacts.email,
            company: companies.name,
          })
          .from(orders)
          .leftJoin(contacts, eq(contacts.id, orders.contactId))
          .leftJoin(companies, eq(companies.id, orders.companyId))
          .where(
            and(
              eq(orders.accountId, accountId),
              or(
                ilike(orders.externalId, pattern),
                ilike(sql`concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})`, pattern),
                ilike(contacts.email, pattern),
                ilike(companies.name, pattern),
              ),
            ),
          )
          .orderBy(desc(orders.orderedAt))
          .limit(PER_TYPE)
      : [],
    seesCampaigns
      ? tx
          .select({ id: campaigns.id, name: campaigns.name, subject: campaigns.subject, status: campaigns.status })
          .from(campaigns)
          .where(and(eq(campaigns.accountId, accountId), or(ilike(campaigns.name, pattern), ilike(campaigns.subject, pattern))))
          .orderBy(desc(campaigns.createdAt))
          .limit(PER_TYPE)
      : [],
    seesAutomations
      ? tx
          .select({ id: automations.id, name: automations.name, status: automations.status })
          .from(automations)
          .where(and(eq(automations.accountId, accountId), ilike(automations.name, pattern)))
          .orderBy(asc(automations.name))
          .limit(PER_TYPE)
      : [],
    seesLists
      ? tx
          .select({ id: mailingLists.id, name: mailingLists.name })
          .from(mailingLists)
          .where(and(eq(mailingLists.accountId, accountId), ilike(mailingLists.name, pattern)))
          .orderBy(asc(mailingLists.name))
          .limit(PER_TYPE)
      : [],
    seesEvents
      ? tx
          .select({ id: events.id, name: events.name, startsOn: events.startsOn, place: events.place })
          .from(events)
          .where(and(eq(events.accountId, accountId), or(ilike(events.name, pattern), ilike(events.place, pattern))))
          .orderBy(desc(events.startsOn))
          .limit(PER_TYPE)
      : [],
    // Reports and dashboards: the database shows only those shared with the role.
    seesReports
      ? tx
          .select({ id: dashboards.id, name: dashboards.name })
          .from(dashboards)
          .where(and(eq(dashboards.accountId, accountId), eq(dashboards.kind, 'custom'), ilike(dashboards.name, pattern)))
          .orderBy(asc(dashboards.name))
          .limit(PER_TYPE)
      : [],
    seesReports
      ? tx
          .select({ id: reports.id, name: reports.name, description: reports.description })
          .from(reports)
          .where(and(eq(reports.accountId, accountId), or(ilike(reports.name, pattern), ilike(reports.description, pattern))))
          .orderBy(asc(reports.name))
          .limit(PER_TYPE)
      : [],
  ])

  return [
    ...people.map(p => ({
      type: 'contact' as const,
      id: p.id,
      title: personName(p) || p.email || 'Contatto senza nome',
      subtitle: [p.email, formatPhone(p.phone)].filter(Boolean).join(' · '),
      href: `/contatti/${p.id}`,
    })),
    ...orgs.map(o => ({
      type: 'company' as const,
      id: o.id,
      title: o.name,
      subtitle: [o.vatNumber && `P.IVA ${o.vatNumber}`, o.email].filter(Boolean).join(' · '),
      href: `/aziende/${o.id}`,
    })),
    ...segs.map(s => ({
      type: 'segment' as const,
      id: s.id,
      title: s.name,
      subtitle: s.objectType === 'contact' ? 'Segmento di persone' : 'Segmento di aziende',
      href: `/segmenti/${s.id}`,
    })),
    ...ords.map(o => ({
      type: 'order' as const,
      id: o.id,
      title: `Ordine di ${personName(o) || o.company || o.email || 'cliente sconosciuto'}`,
      subtitle: [formatDate(o.orderedAt), formatEuro(o.totalCents), ORDER_STATUS[o.status], o.externalId && `n. ${o.externalId} sul sito`]
        .filter(Boolean)
        .join(' · '),
      href: `/ordini/${o.id}`,
    })),
    ...camps.map(c => ({
      type: 'campaign' as const,
      id: c.id,
      title: c.name,
      subtitle: [c.status === 'draft' ? 'Bozza' : 'Campagna', c.subject].filter(Boolean).join(' · '),
      href: c.status === 'draft' ? `/campagne/${c.id}/modifica` : `/campagne/${c.id}`,
    })),
    ...autos.map(a => ({
      type: 'automation' as const,
      id: a.id,
      title: a.name,
      subtitle: `Automazione · ${AUTOMATION_STATUS[a.status]}`,
      href: `/automazioni/${a.id}`,
    })),
    ...lists.map(l => ({ type: 'list' as const, id: l.id, title: l.name, subtitle: 'Mailing list', href: `/liste/${l.id}` })),
    ...evts.map(e => ({
      type: 'event' as const,
      id: e.id,
      title: e.name,
      subtitle: [formatDate(e.startsOn), e.place].filter(Boolean).join(' · '),
      href: `/eventi/${e.id}`,
    })),
    ...dash.map(d => ({ type: 'dashboard' as const, id: d.id, title: d.name, subtitle: 'Dashboard', href: `/report/dashboard/${d.id}` })),
    ...reps.map(r => ({ type: 'report' as const, id: r.id, title: r.name, subtitle: r.description ?? 'Report', href: `/report/${r.id}` })),
  ]
}
