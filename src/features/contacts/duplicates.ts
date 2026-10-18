import 'server-only'
import { and, eq, isNull, ne, or, type SQL } from 'drizzle-orm'
import type { Tx } from '@/db/client'
import { contacts } from '@/db/schema'

export type DuplicateMatch = { id: string; firstName: string | null; lastName: string | null; matchedOn: 'email' | 'phone' }

/** Live contacts of the account with the same (normalized) email or phone. */
export async function findDuplicateContacts(
  tx: Tx,
  accountId: string,
  c: { email: string | null; phone: string | null },
  excludeId?: string,
): Promise<DuplicateMatch[]> {
  const same: SQL[] = []
  if (c.email) same.push(eq(contacts.email, c.email))
  if (c.phone) same.push(eq(contacts.phone, c.phone))
  if (same.length === 0) return []
  const rows = await tx
    .select({ id: contacts.id, firstName: contacts.firstName, lastName: contacts.lastName, email: contacts.email, phone: contacts.phone })
    .from(contacts)
    .where(and(eq(contacts.accountId, accountId), isNull(contacts.deletedAt), or(...same), excludeId ? ne(contacts.id, excludeId) : undefined))
    .limit(10)
  return rows.map(r => ({
    id: r.id,
    firstName: r.firstName,
    lastName: r.lastName,
    matchedOn: c.email && r.email === c.email ? 'email' : 'phone',
  }))
}
