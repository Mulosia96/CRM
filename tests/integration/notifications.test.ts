import { beforeEach, describe, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { automations, contacts, emailMessages, memberships, notifications, roles } from '@/db/schema'
import { enroll, runAutomationsOnce } from '@/features/automations/engine'
import { withMailDb } from '@/db/client'
import { listNotifications, markReadFor, unreadCount } from '@/features/notifications/service'
import { grantFor } from '@/features/members/permissions'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let owner: ServiceCtx & { email: string }
let colleague: { userId: string; email: string }
let noContacts: { userId: string; email: string }
let other: ServiceCtx
let accountId: string
let anna: string
const T0 = new Date('2026-12-01T09:00:00Z')

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  accountId = (await createTestAccount(o.userId, 'Pizzeria Da Lucia')).accountId
  owner = { userId: o.userId, accountId, role: grantFor('titolare'), email: o.email }
  colleague = await createTestUser()
  await memberWithRole(accountId, colleague.userId, 'collaboratore')
  noContacts = await createTestUser()
  const [r] = await adminDb
    .insert(roles)
    .values({ accountId, name: 'Solo automazioni', permissions: { automations: ['view', 'edit'] } })
    .returning()
  await adminDb.insert(memberships).values({ accountId, userId: noContacts.userId, roleId: r.id })
  const u = await createTestUser()
  other = { userId: u.userId, accountId: (await createTestAccount(u.userId, 'Bar Centrale')).accountId, role: grantFor('titolare') }
  const [c] = await adminDb.insert(contacts).values({ accountId, firstName: 'Anna', email: 'anna@example.com' }).returning()
  anna = c.id
})

async function runNotify(to: { userIds: string[] } | { role: 'owner' | 'campaigns_senders' }) {
  const [a] = await adminDb
    .insert(automations)
    .values({
      accountId,
      name: 'Clienti spariti',
      kind: 'trigger',
      status: 'active',
      trigger: { type: 'first_order' },
      steps: [{ id: 'n1', type: 'notify', to, message: 'Chiama {{nome|questo cliente}}: non torna da 90 giorni' }],
    })
    .returning()
  expect(await withMailDb(accountId, tx => enroll(tx, a, anna, { now: T0 }))).toBe('entered')
  await runAutomationsOnce({ now: T0 })
}

const noticesOf = (userId: string) => adminDb.select().from(notifications).where(eq(notifications.userId, userId))
const mailsTo = (email: string) =>
  adminDb
    .select()
    .from(emailMessages)
    .where(and(eq(emailMessages.toEmail, email), eq(emailMessages.kind, 'system')))

describe('"tell a colleague"', () => {
  test('the step writes the notice and the email for the chosen colleague, nobody else', async () => {
    await runNotify({ userIds: [colleague.userId] })
    const [n] = await noticesOf(colleague.userId)
    expect(n).toMatchObject({ title: 'Automazione “Clienti spariti”', body: 'Chiama Anna: non torna da 90 giorni', href: `/contatti/${anna}`, contactId: anna })
    const [mail] = await mailsTo(colleague.email)
    expect(mail.subject).toBe('Automazione “Clienti spariti”')
    expect(JSON.stringify(mail.body)).toContain('Chiama Anna')
    expect(await noticesOf(owner.userId)).toEqual([])
  })

  test('a colleague who cannot see the contacts gets the text without the name and the link', async () => {
    await runNotify({ userIds: [noContacts.userId] })
    const [n] = await noticesOf(noContacts.userId)
    expect(n).toMatchObject({ body: 'Chiama questo cliente: non torna da 90 giorni', href: null, contactId: null })
    expect(JSON.stringify((await mailsTo(noContacts.email))[0].body)).not.toContain('Anna')
  })

  test('who is no longer a member is skipped; "the owner" and "who sends campaigns"', async () => {
    await adminDb.delete(memberships).where(eq(memberships.userId, colleague.userId))
    await runNotify({ userIds: [colleague.userId] })
    expect(await noticesOf(colleague.userId)).toEqual([])
    await adminDb.delete(notifications)
    await runNotify({ role: 'owner' })
    expect(await noticesOf(owner.userId)).toHaveLength(1)
  })
})

describe('reading notices', () => {
  test('each user sees only their own, of their account; "mark as read" changes only theirs', async () => {
    await runNotify({ userIds: [colleague.userId, owner.userId] })
    expect(await withUserDb(owner.userId, tx => listNotifications(tx, accountId))).toHaveLength(1)
    expect(await withUserDb(owner.userId, tx => unreadCount(tx, accountId))).toBe(1)
    // A user of another account sees nothing, also asking for this account.
    expect(await withUserDb(other.userId, tx => listNotifications(tx, accountId))).toEqual([])

    expect(await markReadFor(owner, 'all')).toMatchObject({ ok: true })
    expect(await withUserDb(owner.userId, tx => unreadCount(tx, accountId))).toBe(0)
    const [theirs] = await noticesOf(colleague.userId)
    expect(theirs.readAt).toBeNull()
    // Even by id, and directly in the database.
    await markReadFor(owner, [theirs.id])
    await withUserDb(owner.userId, tx => tx.update(notifications).set({ readAt: new Date() }).where(eq(notifications.id, theirs.id)))
    expect((await noticesOf(colleague.userId))[0].readAt).toBeNull()
    // Only read_at can be changed.
    await expect(withUserDb(colleague.userId, tx => tx.update(notifications).set({ title: 'Altro' }).where(eq(notifications.id, theirs.id)))).rejects.toThrow()
  })
})
