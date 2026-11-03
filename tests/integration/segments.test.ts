import { grantFor } from '@/features/members/permissions'
import { beforeEach, describe, expect, test } from 'vitest'
import { sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { contacts, entityTags } from '@/db/schema'
import { createContactFor, listContacts, updateContactFor } from '@/features/contacts/service'
import { compileFilter } from '@/features/segments/compile'
import { countSegment, saveSegmentFor, segmentWhere } from '@/features/segments/service'
import type { FilterGroup } from '@/features/segments/types'
import { createTagFor, setEntityTagsFor } from '@/features/tags/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let ctx: ServiceCtx
let vip: string

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
  const t = await createTagFor(ctx, { name: 'VIP', color: 'amber' })
  if (!t.ok) throw new Error('tag')
  vip = t.data.id
})

async function person(firstName: string, city: string, tagged = false) {
  const r = await createContactFor(ctx, { firstName, address: { city } })
  if (!r.ok) throw new Error(r.error)
  if (tagged) await setEntityTagsFor(ctx, 'contact', r.data.id, [vip])
  return r.data.id
}

async function names(where: FilterGroup) {
  const { rows } = await withUserDb(ctx.userId, tx =>
    listContacts(tx, ctx.accountId, { page: 1, pageSize: 100, where: compileFilter(where, { objectType: 'contact', accountId: ctx.accountId, defs: [] }) }),
  )
  return rows.map(r => r.firstName).sort()
}

describe('filters on contacts', () => {
  test('city eq Milano AND has_tag VIP', async () => {
    await person('Anna', 'Milano', true)
    await person('Bruno', 'Milano')
    await person('Carla', 'Roma', true)
    expect(
      await names({
        match: 'all',
        conditions: [
          { field: 'address.city', op: 'eq', value: 'milano' },
          { field: 'tags', op: 'has_tag', value: vip },
        ],
      }),
    ).toEqual(['Anna'])
  })

  test('any group', async () => {
    await person('Anna', 'Milano')
    await person('Bruno', 'Roma')
    await person('Carla', 'Napoli')
    expect(
      await names({
        match: 'any',
        conditions: [
          { field: 'address.city', op: 'eq', value: 'Milano' },
          { field: 'address.city', op: 'eq', value: 'Roma' },
        ],
      }),
    ).toEqual(['Anna', 'Bruno'])
  })
})

describe('segments', () => {
  test('dynamic segment follows data changes, static does not', async () => {
    const a = await person('Anna', 'Milano')
    await person('Bruno', 'Roma')
    const dyn = await saveSegmentFor(ctx, {
      name: 'Milanesi',
      objectType: 'contact',
      kind: 'dynamic',
      definition: { match: 'all', conditions: [{ field: 'address.city', op: 'eq', value: 'Milano' }] },
    })
    const fixed = await saveSegmentFor(ctx, { name: 'Lista fissa', objectType: 'contact', kind: 'static', entityIds: [a] })
    if (!dyn.ok || !fixed.ok) throw new Error('segment')
    const count = (id: string) => withUserDb(ctx.userId, tx => countSegment(tx, ctx.accountId, id))
    expect(await count(dyn.data.id)).toBe(1)
    await updateContactFor(ctx, a, { firstName: 'Anna', address: { city: 'Torino' } })
    expect(await count(dyn.data.id)).toBe(0)
    expect(await count(fixed.data.id)).toBe(1)
  })

  test('in_segment with a segment of another account finds nothing', async () => {
    await person('Anna', 'Milano')
    const other = await createTestUser()
    const otherCtx: ServiceCtx = { userId: other.userId, accountId: (await createTestAccount(other.userId)).accountId, role: grantFor('titolare') }
    const foreign = await saveSegmentFor(otherCtx, { name: 'Tutti', objectType: 'contact', kind: 'dynamic', definition: { match: 'all', conditions: [] } })
    if (!foreign.ok) throw new Error('segment')
    const where = await withUserDb(ctx.userId, tx => segmentWhere(tx, ctx.accountId, foreign.data.id))
    const { total } = await withUserDb(ctx.userId, tx => listContacts(tx, ctx.accountId, { page: 1, pageSize: 10, where }))
    expect(total).toBe(0)
  })

  test('segment invalid definition is refused', async () => {
    expect(
      await saveSegmentFor(ctx, {
        name: 'Rotto',
        objectType: 'contact',
        kind: 'dynamic',
        definition: { match: 'all', conditions: [{ field: 'colore', op: 'eq', value: 'x' }] },
      }),
    ).toMatchObject({ ok: false, code: 'invalid' })
  })
})

test('25.000 contacts: filter + tag + page under 1 second', async () => {
  const rows = Array.from({ length: 25_000 }, (_, i) => ({
    accountId: ctx.accountId,
    firstName: `Persona ${i}`,
    address: { city: i % 10 === 0 ? 'Milano' : 'Roma' },
  }))
  for (let i = 0; i < rows.length; i += 2_500) {
    const inserted = await adminDb
      .insert(contacts)
      .values(rows.slice(i, i + 2_500))
      .returning({ id: contacts.id })
    const tagged = inserted.filter((_, j) => j % 3 === 0).map(r => ({ accountId: ctx.accountId, tagId: vip, entityType: 'contact' as const, entityId: r.id }))
    await adminDb.insert(entityTags).values(tagged)
  }
  await adminDb.execute(sql`analyze contacts`)
  const where = compileFilter(
    {
      match: 'all',
      conditions: [
        { field: 'address.city', op: 'eq', value: 'Milano' },
        { field: 'tags', op: 'has_tag', value: vip },
      ],
    },
    { objectType: 'contact', accountId: ctx.accountId, defs: [] },
  )
  const started = performance.now()
  const { total } = await withUserDb(ctx.userId, tx => listContacts(tx, ctx.accountId, { page: 3, pageSize: 50, where }))
  const elapsed = performance.now() - started
  expect(total).toBeGreaterThan(500)
  expect(elapsed).toBeLessThan(1000)
}, 120_000)
