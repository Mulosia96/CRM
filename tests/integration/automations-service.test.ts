import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { accounts, automationEmails, automationEnrollments, automations, consents, contacts, mailingLists } from '@/db/schema'
import { withMailDb } from '@/db/client'
import { enroll } from '@/features/automations/engine'
import {
  createAutomationEmailFor,
  createAutomationFor,
  deleteAutomationEmailFor,
  deleteAutomationFor,
  saveAutomationFor,
  waitingOnRemovedFor,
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

describe('saving the schema', () => {
  test('a draft saves also with problems, and says them on the step', async () => {
    const r = await createAutomationFor(helper, { templateKey: 'benvenuto', listId })
    if (!r.ok) throw new Error(r.error)
    const a = await automation(r.data.id)
    const steps = [...(a.steps as Step[]), { id: 'x1', type: 'email', emailId: '00000000-0000-0000-0000-000000000000' }]
    const s = await saveAutomationFor(helper, a.id, { trigger: a.trigger, steps, reentry: 'every', reentryDays: 5000 })
    if (!s.ok) throw new Error(s.error)
    expect(s.data.errors).toEqual([{ stepId: 'x1', message: 'L’email non esiste' }])
    expect(await automation(a.id)).toMatchObject({ reentry: 'every', reentryDays: 730, version: a.version })
    // A tag that does not exist is said on its step.
    const t = await saveAutomationFor(helper, a.id, {
      trigger: a.trigger,
      steps: [{ id: 't1', type: 'tag', action: 'add', tagId: '00000000-0000-0000-0000-000000000000' }],
      reentry: 'never',
      reentryDays: null,
    })
    expect(t.ok && t.data.errors[0]).toMatchObject({ stepId: 't1', message: 'L’etichetta non esiste' })
    expect(await saveAutomationFor(cassa, a.id, { trigger: a.trigger, steps, reentry: 'never', reentryDays: null })).toMatchObject({
      ok: false,
      code: 'forbidden',
    })
  })

  test('an active one: refused with problems; otherwise a new version, and who waits on a removed step moves on', async () => {
    const r = await createAutomationFor(owner, { templateKey: 'benvenuto', listId })
    if (!r.ok) throw new Error(r.error)
    await adminDb.update(automations).set({ status: 'active', activatedAt: new Date() }).where(eq(automations.id, r.data.id))
    const a = await automation(r.data.id)
    const [c] = await adminDb.insert(contacts).values({ accountId, firstName: 'Anna', email: 'anna@example.com' }).returning()
    await adminDb.insert(consents).values({ accountId, contactId: c.id, purpose: 'email_marketing', status: 'granted', source: 'x', noticeText: 'x' })
    expect(await withMailDb(accountId, tx => enroll(tx, a, c.id, { now: new Date() }))).toBe('entered')
    await adminDb.update(automationEnrollments).set({ nextStepId: 'wait1' }).where(eq(automationEnrollments.automationId, a.id))

    const bad = [...(a.steps as Step[]), { id: 'x1', type: 'email', emailId: '00000000-0000-0000-0000-000000000000' }]
    expect(await saveAutomationFor(owner, a.id, { trigger: a.trigger, steps: bad, reentry: 'never', reentryDays: null })).toMatchObject({
      ok: false,
      code: 'invalid',
    })

    const without = (a.steps as Step[]).filter(s => s.id !== 'wait1')
    expect(await waitingOnRemovedFor(owner, a.id, without)).toMatchObject({ ok: true, data: { people: 1 } })
    const s = await saveAutomationFor(owner, a.id, { trigger: a.trigger, steps: without, reentry: 'never', reentryDays: null })
    expect(s).toMatchObject({ ok: true, data: { errors: [], moved: 1 } })
    expect((await automation(a.id)).version).toBe(a.version + 1)
    const [e] = await adminDb.select().from(automationEnrollments).where(eq(automationEnrollments.automationId, a.id))
    expect(e.nextStepId).toBe('mail2')
  })

  test('emails: a new one; one a step still uses cannot be deleted', async () => {
    const r = await createAutomationFor(owner, { templateKey: 'compleanno' })
    if (!r.ok) throw new Error(r.error)
    const [used] = await emailsOf(r.data.id)
    expect(await deleteAutomationEmailFor(owner, used.id)).toMatchObject({ ok: false, code: 'conflict' })
    const n = await createAutomationEmailFor(owner, r.data.id)
    if (!n.ok) throw new Error(n.error)
    expect(await deleteAutomationEmailFor(owner, n.data.id)).toMatchObject({ ok: true })
    expect(await emailsOf(r.data.id)).toHaveLength(1)
  })
})
