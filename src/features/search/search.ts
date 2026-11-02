import 'server-only'
import { and, asc, desc, eq, ilike, isNull, or, sql } from 'drizzle-orm'
import type { Tx } from '@/db/client'
import { companies, contacts, orders, segments } from '@/db/schema'
import { companyTextMatch } from '@/features/companies/service'
import { contactTextMatch } from '@/features/contacts/service'
import { can, type RoleGrant } from '@/features/members/permissions'
import { formatDate, formatPhone, personName } from '@/lib/format'
import { formatEuro } from '@/lib/money'
import { escapeLike } from '@/lib/sql-helpers'

export type SearchResult = { type: 'contact' | 'company' | 'segment' | 'order'; id: string; title: string; subtitle: string; href: string }

const PER_TYPE = 8
const ORDER_STATUS: Record<string, string> = { pending: 'da completare', completed: 'completato', cancelled: 'annullato' }

/** Data results for the search bar: people, companies, segments and orders of the account, only the parts the role can see. */
export async function searchAll(tx: Tx, accountId: string, q: string, role: RoleGrant): Promise<SearchResult[]> {
  const text = q.trim()
  if (text.length < 2) return []
  const pattern = '%' + escapeLike(text) + '%'
  const seesContacts = can(role, 'contacts', 'view')
  // Same rule as the orders page: the orders list or the cash desk.
  const seesOrders = can(role, 'orders', 'view') || can(role, 'loyalty_desk', 'view')

  const [people, orgs, segs, ords] = await Promise.all([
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
  ]
}
