import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { emailMessages, platformAdmins, subscriptions } from '@/db/schema'
import { createTicketFor, myTickets, openTicketsCount, replyToTicket } from '@/features/support/tickets'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let who: { userId: string; accountId: string; email: string; accountName: string }
let other: { userId: string; accountId: string; email: string; accountName: string }
let admin: { userId: string; email: string }

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  who = { ...u, accountId: (await createTestAccount(u.userId, 'Pizzeria Da Lucia')).accountId, accountName: 'Pizzeria Da Lucia' }
  const o = await createTestUser()
  other = { ...o, accountId: (await createTestAccount(o.userId)).accountId, accountName: 'Altra' }
  admin = await createTestUser()
  await adminDb.insert(platformAdmins).values({ userId: admin.userId })
})

const mailsTo = async (email: string) => (await adminDb.select().from(emailMessages).where(eq(emailMessages.toEmail, email))).map(m => m.subject)

describe('support tickets', () => {
  test('a ticket reaches Simone by email; his answer reaches the person, by email and in their list', async () => {
    const r = await createTicketFor(who, {
      message: 'Non riesco a salvare un ordine',
      severity: 'blocking',
      page: '/ordini/nuovo',
      tech: { browser: 'Firefox' },
    })
    if (!r.ok) throw new Error(r.error)
    expect(await mailsTo(admin.email)).toEqual(['Segnalazione: Non riesco a lavorare – Pizzeria Da Lucia'])
    expect(await openTicketsCount()).toBe(1)
    expect((await replyToTicket(r.data.id, 'Risolto: riprova adesso')).ok).toBe(true)
    expect(await mailsTo(who.email)).toEqual(['Risposta dall’assistenza del CRM'])
    const [t] = await myTickets(who.userId)
    expect(t).toMatchObject({ status: 'answered', page: '/ordini/nuovo', replies: [{ author: 'support', body: 'Risolto: riprova adesso' }] })
    expect(await openTicketsCount()).toBe(0)
  })

  test('each person sees only their own; writing works also in read-only', async () => {
    await adminDb
      .update(subscriptions)
      .set({ status: 'read_only', trialEndsAt: new Date(Date.now() - 1000) })
      .where(eq(subscriptions.accountId, who.accountId))
    expect((await createTicketFor(who, { message: 'Come esporto i dati?', severity: 'question' })).ok).toBe(true)
    expect(await myTickets(other.userId)).toEqual([])
    // Nobody writes a ticket for an account they are not in.
    await expect(createTicketFor({ ...other, accountId: who.accountId }, { message: 'Prova di intrusione', severity: 'question' })).rejects.toThrow()
  })
})
