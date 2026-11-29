import { beforeEach, describe, expect, test } from 'vitest'
import { withUserDb } from '@/db/client'
import { grantFor } from '@/features/members/permissions'
import { archiveCatalogItemFor, listCatalog, saveCatalogItemFor } from '@/features/sales/catalog'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let accountId: string
let ownerId: string
let readerId: string
const owner = () => ({ userId: ownerId, accountId, role: grantFor('titolare') })
const reader = () => ({ userId: readerId, accountId, role: grantFor('sola_lettura') })

beforeEach(async () => {
  await resetDb()
  ownerId = (await createTestUser()).userId
  accountId = (await createTestAccount(ownerId)).accountId
  readerId = (await createTestUser()).userId
  await memberWithRole(accountId, readerId, 'sola_lettura')
})

describe('catalogue', () => {
  test('add, change, search and take out; read only cannot change it', async () => {
    const r = await saveCatalogItemFor(owner(), null, { name: 'Ora di lavoro', unitPriceCents: 4000, vatRate: 22, unit: 'ora' })
    expect(r.ok).toBe(true)
    const id = r.ok ? r.data.id : ''
    expect((await saveCatalogItemFor(owner(), id, { name: 'Ora di lavoro', unitPriceCents: 4500, vatRate: 22, unit: 'ora' })).ok).toBe(true)
    await saveCatalogItemFor(owner(), null, { name: 'Visita medica', unitPriceCents: 8000, vatRate: 0, vatNote: 'Esente art. 10 DPR 633/72' })
    expect((await saveCatalogItemFor(reader(), null, { name: 'X', unitPriceCents: 1, vatRate: 22 })).ok).toBe(false)
    const found = await withUserDb(readerId, tx => listCatalog(tx, accountId, 'lav'))
    expect(found).toMatchObject([{ name: 'Ora di lavoro', unitPriceCents: 4500, unit: 'ora' }])
    await archiveCatalogItemFor(owner(), id)
    expect((await withUserDb(ownerId, tx => listCatalog(tx, accountId))).map(i => i.name)).toEqual(['Visita medica'])
  })

  test('VAT 0 needs the wording of the exemption', async () => {
    const r = await saveCatalogItemFor(owner(), null, { name: 'Visita', unitPriceCents: 8000, vatRate: 0 })
    expect(r.ok).toBe(false)
  })
})
