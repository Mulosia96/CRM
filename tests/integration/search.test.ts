import { grantFor } from '@/features/members/permissions'
import { beforeEach, expect, test } from 'vitest'
import { withUserDb } from '@/db/client'
import { createCompanyFor } from '@/features/companies/service'
import { createContactFor } from '@/features/contacts/service'
import { searchAll } from '@/features/search/search'
import { saveSegmentFor } from '@/features/segments/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let ctx: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
})

const search = (q: string, c = ctx) => withUserDb(c.userId, tx => searchAll(tx, c.accountId, q))

test('a phone written with spaces finds the contact', async () => {
  await createContactFor(ctx, { firstName: 'Mario', phone: '+393451234567' })
  const r = await search('345 123')
  expect(r).toEqual([expect.objectContaining({ type: 'contact', title: 'Mario' })])
})

test('a VAT number finds the company', async () => {
  await createCompanyFor(ctx, { name: 'Rossi srl', vatNumber: 'IT01234567890' })
  const r = await search('01234567')
  expect(r).toEqual([expect.objectContaining({ type: 'company', title: 'Rossi srl' })])
})

test('segments are found by name', async () => {
  await saveSegmentFor(ctx, { name: 'Clienti fedeli', objectType: 'contact', kind: 'static', entityIds: [] })
  expect((await search('fedeli')).map(r => r.type)).toEqual(['segment'])
})

test('no results from other accounts', async () => {
  await createContactFor(ctx, { firstName: 'Segreto' })
  const other = await createTestUser()
  const otherCtx: ServiceCtx = { userId: other.userId, accountId: (await createTestAccount(other.userId)).accountId, role: grantFor('titolare') }
  expect(await search('segreto', otherCtx)).toEqual([])
})

test('one character returns nothing', async () => {
  await createContactFor(ctx, { firstName: 'Anna' })
  expect(await search('a')).toEqual([])
})
