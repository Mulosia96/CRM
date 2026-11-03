import { beforeEach, describe, expect, test } from 'vitest'
import { softDeleteFor } from '@/features/bulk-ops/service'
import { createContactFor } from '@/features/contacts/service'
import { exportListFor } from '@/features/export/service'
import { erasePersonFor } from '@/features/gdpr/erase'
import { exportPersonFor } from '@/features/gdpr/person-export'
import { enrollFor } from '@/features/loyalty/service'
import { saveProgramFor } from '@/features/loyalty/program'
import { DEFAULT_PROGRAM } from '@/features/loyalty/rules'
import { grantFor, type PresetKey } from '@/features/members/permissions'
import { addMember } from '@/features/members/service'
import { placeOrderFor } from '@/features/orders/with-loyalty'
import { saveSegmentFor } from '@/features/segments/service'
import { createSiteKeyFor } from '@/features/sites/service'
import { createTagFor, updateTagFor } from '@/features/tags/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let owner: ServiceCtx
let accountId: string
const as: Partial<Record<PresetKey, ServiceCtx>> = {}

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  accountId = (await createTestAccount(o.userId)).accountId
  owner = { userId: o.userId, accountId, role: grantFor('titolare') }
  for (const preset of ['responsabile', 'collaboratore', 'cassa', 'marketing', 'sola_lettura'] as const) {
    const u = await createTestUser()
    await memberWithRole(accountId, u.userId, preset)
    as[preset] = { userId: u.userId, accountId, role: grantFor(preset) }
  }
})

async function contact(name = 'Anna') {
  const r = await createContactFor(owner, { firstName: name, force: true })
  if (!r.ok) throw new Error(r.error)
  return r.data.id
}

const forbidden = { ok: false, code: 'forbidden' }
const allowed = { ok: true }

describe('cassa', () => {
  test('creates an order', async () =>
    expect(await placeOrderFor(as.cassa!, { channel: 'banco', totalCents: 1000, status: 'completed' })).toMatchObject(allowed))
  test('uses the cash desk', async () => expect(await enrollFor(as.cassa!, await contact(), 'Banco')).toMatchObject(allowed))
  test('cannot export contacts', async () => expect(await exportListFor(as.cassa!, { object: 'contact', format: 'csv' })).toMatchObject(forbidden))
  test('cannot save a segment', async () =>
    expect(await saveSegmentFor(as.cassa!, { name: 'X', objectType: 'contact', kind: 'dynamic', definition: { match: 'all', conditions: [] } })).toMatchObject(
      forbidden,
    ))
  test('cannot change the loyalty rules', async () => expect(await saveProgramFor(as.cassa!, DEFAULT_PROGRAM)).toMatchObject(forbidden))
})

describe('marketing', () => {
  test('exports contacts', async () => expect(await exportListFor(as.marketing!, { object: 'contact', format: 'csv' })).toMatchObject(allowed))
  test('cannot create an order', async () =>
    expect(await placeOrderFor(as.marketing!, { channel: 'banco', totalCents: 1000, status: 'completed' })).toMatchObject(forbidden))
  test('cannot use the cash desk', async () => expect(await enrollFor(as.marketing!, await contact(), 'Banco')).toMatchObject(forbidden))
})

describe('sola lettura', () => {
  test('cannot create a contact', async () => expect(await createContactFor(as.sola_lettura!, { firstName: 'Bruno' })).toMatchObject(forbidden))
  test('cannot move even a single contact to the trash', async () =>
    expect(await softDeleteFor(as.sola_lettura!, 'contact', [await contact()])).toMatchObject(forbidden))
})

describe('responsabile', () => {
  test('manages site keys', async () => expect(await createSiteKeyFor(as.responsabile!, 'Sito')).toMatchObject(allowed))
  test('a role with only "sites: edit" cannot create a key, which records sales and points', async () => {
    const webDesigner = { ...as.sola_lettura!, role: { ...as.sola_lettura!.role, preset: null, permissions: { sites: ['view', 'edit'] } } } as ServiceCtx
    expect(await createSiteKeyFor(webDesigner, 'Sito')).toMatchObject(forbidden)
  })
  test('cannot invite a user (owner only)', async () => expect(await addMember(as.responsabile!, 'x@test.local', 'non-un-ruolo')).toMatchObject(forbidden))
  test('cannot erase a person (owner only)', async () => expect(await erasePersonFor(as.responsabile!, await contact())).toMatchObject(forbidden))
})

describe('collaboratore: exactly as before the roles', () => {
  test('deletes a single contact', async () => expect(await softDeleteFor(as.collaboratore!, 'contact', [await contact()])).toMatchObject(allowed))
  test("downloads one person's data (right of access), as before", async () =>
    expect(await exportPersonFor(as.collaboratore!, await contact())).toMatchObject(allowed))
  test("read only cannot download a person's data", async () => expect(await exportPersonFor(as.sola_lettura!, await contact())).toMatchObject(forbidden))
  test('cannot delete two contacts at once', async () =>
    expect(await softDeleteFor(as.collaboratore!, 'contact', [await contact('A'), await contact('B')])).toMatchObject(forbidden))
  test('cannot export', async () => expect(await exportListFor(as.collaboratore!, { object: 'contact', format: 'csv' })).toMatchObject(forbidden))
  test('creates a tag while tagging a contact, but cannot rename it in the settings', async () => {
    const t = await createTagFor(as.collaboratore!, { name: 'VIP', color: 'slate' })
    if (!t.ok) throw new Error(t.error)
    expect(await updateTagFor(as.collaboratore!, t.data.id, { name: 'Clienti VIP', color: 'slate' })).toMatchObject(forbidden)
  })
  test('sola lettura cannot even create a tag', async () =>
    expect(await createTagFor(as.sola_lettura!, { name: 'X', color: 'slate' })).toMatchObject(forbidden))
})
