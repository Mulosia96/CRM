import 'server-only'
import { and, asc, eq, isNull, sql } from 'drizzle-orm'
import type { Tx } from '@/db/client'
import { companies, contacts, segments } from '@/db/schema'
import { companyTextMatch } from '@/features/companies/service'
import { contactTextMatch } from '@/features/contacts/service'
import { formatPhone, personName } from '@/lib/format'
import { escapeLike } from '@/lib/sql-helpers'

export type SearchResult = { type: 'contact' | 'company' | 'segment'; id: string; title: string; subtitle: string; href: string }

const PER_TYPE = 8

/** Data results for the search bar: people, companies and segments of the account. */
export async function searchAll(tx: Tx, accountId: string, q: string): Promise<SearchResult[]> {
  const text = q.trim()
  if (text.length < 2) return []

  const [people, orgs, segs] = await Promise.all([
    tx
      .select({ id: contacts.id, firstName: contacts.firstName, lastName: contacts.lastName, email: contacts.email, phone: contacts.phone })
      .from(contacts)
      .where(and(eq(contacts.accountId, accountId), isNull(contacts.deletedAt), contactTextMatch(text)))
      .orderBy(asc(contacts.lastName), asc(contacts.firstName))
      .limit(PER_TYPE),
    tx
      .select({ id: companies.id, name: companies.name, vatNumber: companies.vatNumber, email: companies.email })
      .from(companies)
      .where(and(eq(companies.accountId, accountId), isNull(companies.deletedAt), companyTextMatch(text)))
      .orderBy(asc(companies.name))
      .limit(PER_TYPE),
    tx
      .select({ id: segments.id, name: segments.name, objectType: segments.objectType })
      .from(segments)
      .where(and(eq(segments.accountId, accountId), sql`${segments.name} ilike ${'%' + escapeLike(text) + '%'}`))
      .orderBy(asc(segments.name))
      .limit(PER_TYPE),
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
  ]
}
