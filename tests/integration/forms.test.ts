import { grantFor } from '@/features/members/permissions'
import { beforeEach, describe, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { consents, contacts, emailMessages, entityTags, listSubscriptions, timelineEvents } from '@/db/schema'
import { createFormFor, listForms, submitForm, updateFormFor, type FormInput } from '@/features/sites/forms'
import { createTagFor } from '@/features/tags/service'
import { confirmSubscription } from '@/features/email/unsubscribe'
import { createListFor } from '@/features/mailing-lists/service'
import { withUserDb } from '@/db/client'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let a: ServiceCtx
let b: ServiceCtx
let tagId: string
let formId: string

const base: FormInput = {
  name: 'Contatti',
  items: [
    { key: 'name', label: 'Nome e cognome', required: false },
    { key: 'email', label: 'Email', required: false },
    { key: 'phone', label: 'Telefono', required: false },
    { key: 'message', label: 'Messaggio', required: false },
  ],
  privacyUrl: 'https://pizzeria.example/privacy',
  consentText: 'Voglio ricevere le offerte',
  requireConsentEmail: false,
  successMessage: 'Grazie!',
}

beforeEach(async () => {
  await resetDb()
  const ua = await createTestUser()
  const ub = await createTestUser()
  a = { userId: ua.userId, accountId: (await createTestAccount(ua.userId)).accountId, role: grantFor('titolare') }
  b = { userId: ub.userId, accountId: (await createTestAccount(ub.userId)).accountId, role: grantFor('titolare') }
  const t = await createTagFor(a, { name: 'Dal sito', color: 'slate' })
  if (!t.ok) throw new Error('setup tag')
  tagId = t.data.id
  const f = await createFormFor(a, { ...base, tagId })
  if (!f.ok) throw new Error(f.error)
  formId = f.data.id
})

const rowsOf = (accountId: string) => adminDb.select().from(contacts).where(eq(contacts.accountId, accountId))

describe('embedded form', () => {
  test('a submission creates the person with source "form", the tag, the consent and the timeline', async () => {
    const r = await submitForm(formId, { name: 'Anna Rossi', email: 'anna@example.com', message: 'Avete posto sabato?', consentEmail: true })
    expect(r).toEqual({ ok: true, data: { message: 'Grazie!' } })
    const [c] = await rowsOf(a.accountId)
    expect(c).toMatchObject({ firstName: 'Anna', lastName: 'Rossi', email: 'anna@example.com', source: 'form', createdBy: null })
    expect(await adminDb.select().from(entityTags).where(eq(entityTags.entityId, c.id))).toMatchObject([{ tagId, entityType: 'contact' }])
    expect(await adminDb.select().from(consents).where(eq(consents.contactId, c.id))).toMatchObject([
      { purpose: 'email_marketing', status: 'granted', source: 'Modulo: Contatti', noticeText: 'Voglio ricevere le offerte' },
    ])
    const events = await adminDb.select().from(timelineEvents).where(eq(timelineEvents.entityId, c.id))
    expect(events.find(e => e.kind === 'form')?.data).toMatchObject({ formName: 'Contatti', message: 'Avete posto sabato?' })
  })

  test('a second submission of the same person adds no duplicate', async () => {
    await submitForm(formId, { email: 'anna@example.com' })
    await submitForm(formId, { email: 'ANNA@example.com', phone: '345 123 4567' })
    const rows = await rowsOf(a.accountId)
    expect(rows).toHaveLength(1)
    expect(rows[0].phone).toBe('+393451234567')
  })

  test('without email nor phone → invalid', async () => {
    expect(await submitForm(formId, { name: 'Anna', message: 'Ciao' })).toMatchObject({ ok: false, code: 'invalid' })
    expect(await rowsOf(a.accountId)).toHaveLength(0)
  })

  test('the hidden anti-spam field filled → ok, nothing created', async () => {
    expect(await submitForm(formId, { email: 'bot@example.com', website: 'http://spam.example' })).toMatchObject({ ok: true })
    expect(await rowsOf(a.accountId)).toHaveLength(0)
  })

  test('a form that requires the consent refuses a submission without it', async () => {
    await updateFormFor(a, formId, { ...base, tagId, requireConsentEmail: true, active: true })
    expect(await submitForm(formId, { email: 'anna@example.com' })).toMatchObject({ ok: false, code: 'invalid' })
  })

  test('a deactivated form answers not_found', async () => {
    await updateFormFor(a, formId, { ...base, tagId, active: false })
    expect(await submitForm(formId, { email: 'anna@example.com' })).toMatchObject({ ok: false, code: 'not_found' })
    expect(await submitForm('00000000-0000-4000-8000-000000000000', { email: 'anna@example.com' })).toMatchObject({ ok: false, code: 'not_found' })
  })

  test('a form of another account writes only into its own account', async () => {
    const other = await createFormFor(b, { ...base, name: 'Modulo B' })
    if (!other.ok) throw new Error(other.error)
    await submitForm(other.data.id, { email: 'anna@example.com' })
    expect(await rowsOf(a.accountId)).toHaveLength(0)
    expect(await rowsOf(b.accountId)).toHaveLength(1)
  })

  test('a form cannot use a tag of another account', async () => {
    expect(await createFormFor(b, { ...base, tagId })).toMatchObject({ ok: false, code: 'not_found' })
  })

  test('a form needs the email or the phone among its fields; only the owner creates forms', async () => {
    expect(await createFormFor(a, { ...base, items: [{ key: 'name', label: 'Nome', required: false }] })).toMatchObject({ ok: false, code: 'invalid' })
    expect(await createFormFor({ ...a, role: grantFor('collaboratore') }, base)).toMatchObject({ ok: false, code: 'forbidden' })
  })

  test('members list the forms of their account only', async () => {
    expect((await withUserDb(a.userId, tx => listForms(tx, a.accountId))).map(f => f.name)).toEqual(['Contatti'])
  })
})

describe('form that subscribes to a mailing list (double opt-in)', () => {
  let listId: string
  let listFormId: string

  beforeEach(async () => {
    const l = await createListFor(a, { name: 'Newsletter' })
    if (!l.ok) throw new Error(l.error)
    listId = l.data.id
    const f = await createFormFor(a, { ...base, name: 'Iscriviti', listId })
    if (!f.ok) throw new Error(f.error)
    listFormId = f.data.id
  })

  const subscription = async (contactId: string) =>
    (
      await adminDb
        .select()
        .from(listSubscriptions)
        .where(and(eq(listSubscriptions.listId, listId), eq(listSubscriptions.contactId, contactId)))
    )[0]
  const person = async () => (await rowsOf(a.accountId)).find(c => c.email === 'anna@example.com')!
  const confirmEmails = () => adminDb.select().from(emailMessages).where(eq(emailMessages.kind, 'confirm')).orderBy(emailMessages.queuedAt)
  /** The confirmation token inside the queued email (base64url characters and the dot). */
  const tokenOf = (body: unknown) => /\/conferma\/([A-Za-z0-9_.-]+)/.exec(JSON.stringify(body))![1]

  test('the subscription waits for the confirmation; no consent yet; the confirmation email is queued', async () => {
    expect(await submitForm(listFormId, { email: 'anna@example.com', consentEmail: true })).toMatchObject({ ok: true })
    const anna = await person()
    expect(await subscription(anna.id)).toMatchObject({ status: 'pending', source: 'form', formId: listFormId, confirmTokenHash: expect.any(String) })
    expect(await adminDb.select().from(consents).where(eq(consents.contactId, anna.id))).toEqual([])
    const queued = await confirmEmails()
    expect(queued).toHaveLength(1)
    expect(queued[0]).toMatchObject({ toEmail: 'anna@example.com', status: 'queued', contactId: anna.id })
    expect(JSON.stringify(queued[0].body)).toContain('/conferma/')
  })

  test('without the consent ticked nobody is subscribed and no email leaves', async () => {
    await submitForm(listFormId, { email: 'anna@example.com', consentEmail: false })
    expect(await subscription((await person()).id)).toBeUndefined()
    expect(await confirmEmails()).toEqual([])
  })

  test('the link of the email confirms and records the consent of the form', async () => {
    await submitForm(listFormId, { email: 'anna@example.com', consentEmail: true })
    const [m] = await confirmEmails()
    const token = tokenOf(m.body)
    expect(await confirmSubscription(token)).toMatchObject({ ok: true, data: { list: 'Newsletter', already: false } })
    const anna = await person()
    expect(await subscription(anna.id)).toMatchObject({ status: 'subscribed' })
    expect(await adminDb.select().from(consents).where(eq(consents.contactId, anna.id))).toMatchObject([
      { status: 'granted', source: 'Modulo: Iscriviti', noticeText: 'Voglio ricevere le offerte' },
    ])
  })

  test('who left the list comes back only this way: pending again, a new email, then subscribed after the click', async () => {
    await submitForm(listFormId, { email: 'anna@example.com', consentEmail: true })
    const anna = await person()
    await adminDb.update(listSubscriptions).set({ status: 'unsubscribed', unsubscribedAt: new Date() }).where(eq(listSubscriptions.contactId, anna.id))
    await submitForm(listFormId, { email: 'anna@example.com', consentEmail: true })
    expect(await subscription(anna.id)).toMatchObject({ status: 'pending' })
    const emails = await confirmEmails()
    expect(emails).toHaveLength(2)
    const latest = tokenOf(emails.at(-1)!.body)
    expect(await confirmSubscription(latest)).toMatchObject({ ok: true })
    expect(await subscription(anna.id)).toMatchObject({ status: 'subscribed' })
  })
})
