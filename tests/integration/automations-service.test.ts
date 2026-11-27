import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { accounts, automationEmails, automations, mailingLists } from '@/db/schema'
import {
  createAutomationFor,
  deleteAutomationFor,
  duplicateAutomationFor,
  listAutomations,
  renameAutomationFor,
  templatesFor,
} from '@/features/automations/service'
import { flatten, type Step } from '@/features/automations/schema'
import { grantFor } from '@/features/members/permissions'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let owner: ServiceCtx
let cassa: ServiceCtx
let helper: ServiceCtx
let accountId: string
let listId: string

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  accountId = (await createTestAccount(o.userId, 'Pizzeria Da Lucia')).accountId
  await adminDb
    .update(accounts)
    .set({ modules: { loyalty: true, orders: true, sales: false, campaigns: true, events: true } })
    .where(eq(accounts.id, accountId))
  owner = { userId: o.userId, accountId, role: grantFor('titolare') }
  const c = await createTestUser()
  await memberWithRole(accountId, c.userId, 'cassa')
  cassa = { userId: c.userId, accountId, role: grantFor('cassa') }
  const h = await createTestUser()
  await memberWithRole(accountId, h.userId, 'collaboratore')
  helper = { userId: h.userId, accountId, role: grantFor('collaboratore') }
  const [l] = await adminDb.insert(mailingLists).values({ accountId, name: 'Newsletter' }).returning()
  listId = l.id
})

const automation = async (id: string) => (await adminDb.select().from(automations).where(eq(automations.id, id)))[0]
const emailsOf = (id: string) => adminDb.select().from(automationEmails).where(eq(automationEmails.automationId, id))

describe('creating', () => {
  test('from the welcome template: a draft with its own three emails and the steps pointing to them', async () => {
    const r = await createAutomationFor(helper, { templateKey: 'benvenuto', listId })
    if (!r.ok) throw new Error(r.error)
    const a = await automation(r.data.id)
    expect(a).toMatchObject({ status: 'draft', kind: 'sequence', templateKey: 'benvenuto', trigger: { type: 'list_joined', listId } })
    const emails = await emailsOf(a.id)
    expect(emails.map(e => e.subject)).toEqual(['Benvenuto da {{attivita}}', 'Un consiglio per te, {{nome|cliente}}', 'Un regalo di benvenuto da {{attivita}}'])
    const emailSteps = flatten(a.steps as Step[]).filter(s => s.type === 'email')
    expect(emailSteps.map(s => (s.type === 'email' ? s.emailId : '')).sort()).toEqual(emails.map(e => e.id).sort())
  })

  test('the welcome needs its list; a template of a part not switched on is not offered', async () => {
    expect(await createAutomationFor(owner, { templateKey: 'benvenuto' })).toMatchObject({ ok: false, code: 'invalid' })
    expect(await createAutomationFor(owner, { templateKey: 'preventivo' })).toMatchObject({ ok: false, code: 'not_found' })
    const keys = (await withUserDb(owner.userId, tx => templatesFor(tx, accountId))).map(t => t.key)
    expect(keys).toEqual(['benvenuto', 'compleanno', 'premio', 'livello', 'ci-manchi', 'primo-ordine'])
  })

  test('from zero, and only with automations.edit', async () => {
    const r = await createAutomationFor(owner, { blank: 'newsletter' })
    if (!r.ok) throw new Error(r.error)
    expect(await automation(r.data.id)).toMatchObject({ status: 'draft', kind: 'newsletter', schedule: { every: 'week' } })
    expect(await createAutomationFor(cassa, { blank: 'trigger' })).toMatchObject({ ok: false, code: 'forbidden' })
  })
})

describe('changing', () => {
  test('duplicate copies emails as new ones; rename', async () => {
    const r = await createAutomationFor(owner, { templateKey: 'ci-manchi' })
    if (!r.ok) throw new Error(r.error)
    const d = await duplicateAutomationFor(owner, r.data.id)
    if (!d.ok) throw new Error(d.error)
    const copy = await automation(d.data.id)
    expect(copy).toMatchObject({ name: 'Copia di “Ci manchi” dopo 60 giorni', status: 'draft' })
    const [orig] = await emailsOf(r.data.id)
    const [mine] = await emailsOf(copy.id)
    expect(mine.id).not.toBe(orig.id)
    expect(flatten(copy.steps as Step[]).find(s => s.type === 'email')).toMatchObject({ emailId: mine.id })
    expect(await renameAutomationFor(owner, copy.id, '  ')).toMatchObject({ ok: false, code: 'invalid' })
    expect(await renameAutomationFor(owner, copy.id, 'Tornate da noi')).toMatchObject({ ok: true })
    const list = await withUserDb(owner.userId, tx => listAutomations(tx, accountId))
    expect(list.map(a => a.name).sort()).toEqual(['Tornate da noi', '“Ci manchi” dopo 60 giorni'])
    expect(list[0]).toMatchObject({ inside: 0, entered30d: 0, lastEmailAt: null })
  })

  test('deleting needs automations.delete and a draft or switched off automation', async () => {
    const r = await createAutomationFor(owner, { templateKey: 'compleanno' })
    if (!r.ok) throw new Error(r.error)
    expect(await deleteAutomationFor(helper, r.data.id)).toMatchObject({ ok: false, code: 'forbidden' })
    await adminDb.update(automations).set({ status: 'active' }).where(eq(automations.id, r.data.id))
    expect(await deleteAutomationFor(owner, r.data.id)).toMatchObject({ ok: false, code: 'conflict' })
    // Also the database refuses.
    await expect(withUserDb(owner.userId, tx => tx.delete(automations).where(eq(automations.id, r.data.id)))).rejects.toThrow()
    await adminDb.update(automations).set({ status: 'off' }).where(eq(automations.id, r.data.id))
    expect(await deleteAutomationFor(owner, r.data.id)).toMatchObject({ ok: true })
    expect(await automation(r.data.id)).toBeUndefined()
  })
})
