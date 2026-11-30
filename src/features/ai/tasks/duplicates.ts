import 'server-only'
import { and, eq, inArray, isNull, sql } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb } from '@/db/client'
import { contacts } from '@/db/schema'
import { requirePermission } from '@/features/members/permissions'
import { ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { creditsFor } from '../credits'
import { runAiTask } from '../run'

// Trova doppioni (plan tappa 9, Task 6 step 3). The CRM finds the groups (same email, same phone, same name); the AI
// only says which look like the same person and why. Merging stays the one of tappa 1, one group at a time.

export const DUPLICATE_GROUPS_MAX = 60

export type DuplicateMember = { id: string; name: string; email: string; phone: string; city: string; createdAt: string }
export type DuplicateGroup = { key: string; matchedOn: 'email' | 'phone' | 'name'; members: DuplicateMember[]; keepId: string; reason: string }

const SYSTEM = `Sei l'assistente di un CRM italiano. Ricevi gruppi di contatti che il CRM pensa possano essere doppioni (stessa email, stesso telefono o stesso nome).

Per ogni gruppo di' se sembrano la stessa persona (same) e perché, in una frase breve in italiano (reason).

Regole:
- Lo stesso nome con città o telefoni diversi può essere una persona diversa: in quel caso same è false.
- Lo stesso telefono o la stessa email con nomi compatibili (soprannomi, iniziali, nome mancante) è quasi sempre la stessa persona.
- Copia esattamente la chiave del gruppo in key.`

const schema = z.object({ groups: z.array(z.object({ key: z.string(), same: z.boolean(), reason: z.string() })) })

function fake(input: string): z.infer<typeof schema> {
  const groups = JSON.parse(input.slice(input.indexOf('GRUPPI:') + 7)) as { key: string; contatti: { citta: string }[] }[]
  return {
    groups: groups.map(g => {
      const cities = new Set(g.contatti.map(c => c.citta.toLowerCase()).filter(Boolean))
      const same = !g.key.startsWith('name:') || cities.size <= 1
      return { key: g.key, same, reason: same ? 'Stessi dati di contatto e nomi compatibili' : 'Stesso nome ma città diverse' }
    }),
  }
}

/** Candidate groups found by the CRM: live contacts with the same email, phone or full name (case and spaces ignored). */
async function candidateGroups(ctx: ServiceCtx): Promise<{ key: string; ids: string[] }[]> {
  const rows = await withUserDb(ctx.userId, tx =>
    tx.execute<{ key: string; ids: string[] }>(sql`
      with live as (
        select id, email, phone, lower(regexp_replace(trim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')), '\s+', ' ', 'g')) as full_name, created_at
        from contacts where account_id = ${ctx.accountId} and deleted_at is null
      ), keys as (
        select 'email:' || email as key, id, created_at from live where email is not null
        union all select 'phone:' || phone, id, created_at from live where phone is not null
        union all select 'name:' || full_name, id, created_at from live where position(' ' in full_name) > 0
      )
      select key, array_agg(id order by created_at, id) as ids from keys group by key having count(*) between 2 and 10
      order by min(created_at) limit 300`),
  )
  // A pair found twice (same email and same phone) is one group: the first key wins.
  const seen = new Set<string>()
  const out: { key: string; ids: string[] }[] = []
  for (const r of rows) {
    const sig = [...r.ids].sort().join(',')
    if (seen.has(sig)) continue
    seen.add(sig)
    out.push({ key: r.key, ids: r.ids })
    if (out.length === DUPLICATE_GROUPS_MAX) break
  }
  return out
}

/** The groups the AI thinks are the same person; the oldest contact of each group is the one to keep. */
export async function findDuplicatesFor(ctx: ServiceCtx): Promise<ActionResult<{ groups: DuplicateGroup[]; checked: number }>> {
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  const candidates = await candidateGroups(ctx)
  if (candidates.length === 0) return ok({ groups: [], checked: 0 })
  const ids = [...new Set(candidates.flatMap(g => g.ids))]
  const rows = await withUserDb(ctx.userId, tx =>
    tx
      .select({ id: contacts.id, firstName: contacts.firstName, lastName: contacts.lastName, email: contacts.email, phone: contacts.phone, address: contacts.address, createdAt: contacts.createdAt })
      .from(contacts)
      .where(and(eq(contacts.accountId, ctx.accountId), inArray(contacts.id, ids), isNull(contacts.deletedAt))),
  )
  const byId = new Map(
    rows.map(c => [
      c.id,
      {
        id: c.id,
        name: [c.firstName, c.lastName].filter(Boolean).join(' '),
        email: c.email ?? '',
        phone: c.phone ?? '',
        city: c.address.city ?? '',
        createdAt: c.createdAt.toISOString(),
      } satisfies DuplicateMember,
    ]),
  )
  const groups = candidates.map(g => ({ key: g.key, members: g.ids.map(id => byId.get(id)).filter(m => m !== undefined) })).filter(g => g.members.length > 1)
  const out: DuplicateGroup[] = []
  const r = await runAiTask(ctx, {
    task: 'duplicates',
    credits: creditsFor('duplicates', groups.length),
    proposesChanges: true,
    request: {
      system: SYSTEM,
      input: `GRUPPI:${JSON.stringify(groups.map(g => ({ key: g.key, contatti: g.members.map(m => ({ nome: m.name, email: m.email, telefono: m.phone, citta: m.city })) })))}`,
      schema,
      maxTokens: 16000,
      fake,
    },
    check(a) {
      const byKey = new Map(groups.map(g => [g.key, g]))
      for (const v of a.groups) {
        const g = byKey.get(v.key)
        if (!g || !v.same) continue
        byKey.delete(v.key)
        out.push({ key: g.key, matchedOn: g.key.split(':')[0] as DuplicateGroup['matchedOn'], members: g.members, keepId: g.members[0].id, reason: v.reason.slice(0, 200) })
      }
      return null
    },
  })
  return r.ok ? ok({ groups: out, checked: groups.length }) : r
}
