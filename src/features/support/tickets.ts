import 'server-only'
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'
import { z } from 'zod'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { supportTicketReplies, supportTickets, type TicketSeverity, type TicketStatus } from '@/db/schema'
import { emailPeople } from '@/features/billing/notify'
import { fail, ok, type ActionResult } from '@/lib/action-result'

// "Scrivi all'assistenza" (plan tappa 8, Task 10). Also in read-only: asking for help is always possible.

export const SEVERITY_LABEL: Record<TicketSeverity, string> = {
  blocking: 'Non riesco a lavorare',
  problem: 'Qualcosa non va',
  question: 'Una domanda',
}

export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = { open: 'In attesa di risposta', answered: 'Risposta arrivata', closed: 'Chiusa' }

const ticketInput = z.object({
  message: z.string().trim().min(5, 'Racconta cosa è successo').max(5000),
  severity: z.enum(['blocking', 'problem', 'question']),
  page: z.string().trim().max(300).nullable().optional(),
  tech: z.record(z.string(), z.string().max(1000)).nullable().optional(),
})

type Who = { userId: string; accountId: string; email: string; accountName: string }

async function adminEmails(): Promise<string[]> {
  const rows = (await adminDb.execute<{ email: string }>(
    sql`select u.email from platform_admins p join auth.users u on u.id = p.user_id where u.email is not null`,
  )) as unknown as { email: string }[]
  return rows.map(r => r.email)
}

export async function createTicketFor(who: Who, input: unknown): Promise<ActionResult<{ id: string }>> {
  const p = ticketInput.safeParse(input)
  if (!p.success) return fail(p.error.issues[0]?.message ?? 'Dati non validi', 'invalid')
  const page = p.data.page?.startsWith('/') ? p.data.page : null
  const [row] = await withUserDb(who.userId, tx =>
    tx
      .insert(supportTickets)
      .values({ accountId: who.accountId, userId: who.userId, severity: p.data.severity, message: p.data.message, page, tech: p.data.tech ?? null })
      .returning({ id: supportTickets.id }),
  )
  await emailPeople(
    who.accountId,
    await adminEmails(),
    {
      subject: `Segnalazione: ${SEVERITY_LABEL[p.data.severity]} – ${who.accountName}`,
      title: `${SEVERITY_LABEL[p.data.severity]} da ${who.accountName}`,
      text: `${who.email} ha scritto${page ? ` dalla pagina ${page}` : ''}:\n\n${p.data.message}`,
      button: { label: 'Rispondi dal pannello', path: `/pannello/segnalazioni/${row.id}` },
    },
    'Ricevi questa email perché gestisci il CRM.',
  )
  return ok({ id: row.id })
}

export type TicketView = {
  id: string
  severity: TicketSeverity
  status: TicketStatus
  message: string
  page: string | null
  createdAt: Date
  replies: { author: 'support' | 'user'; body: string; createdAt: Date }[]
}

/** "Le mie segnalazioni": only the person's own (RLS). */
export async function myTickets(userId: string): Promise<TicketView[]> {
  return withUserDb(userId, async tx => {
    const tickets = await tx.select().from(supportTickets).orderBy(desc(supportTickets.createdAt)).limit(50)
    if (tickets.length === 0) return []
    const replies = await tx
      .select()
      .from(supportTicketReplies)
      .where(
        inArray(
          supportTicketReplies.ticketId,
          tickets.map(t => t.id),
        ),
      )
      .orderBy(asc(supportTicketReplies.createdAt))
    return tickets.map(t => ({
      id: t.id,
      severity: t.severity,
      status: t.status,
      message: t.message,
      page: t.page,
      createdAt: t.createdAt,
      replies: replies.filter(r => r.ticketId === t.id).map(r => ({ author: r.author, body: r.body, createdAt: r.createdAt })),
    }))
  })
}

// ── Panel (the caller checked requireAdmin) ──

export async function listTicketsForAdmin(status?: TicketStatus) {
  const rows = (await adminDb.execute<{
    id: string
    severity: TicketSeverity
    status: TicketStatus
    message: string
    created_at: string
    account_id: string
    account_name: string
    email: string | null
  }>(sql`
    select t.id, t.severity, t.status, t.message, t.created_at, t.account_id, a.name as account_name, u.email
    from support_tickets t join accounts a on a.id = t.account_id left join auth.users u on u.id = t.user_id
    ${status ? sql`where t.status = ${status}` : sql``}
    order by case t.severity when 'blocking' then 0 when 'problem' then 1 else 2 end, t.created_at desc
    limit 200`)) as unknown as {
    id: string
    severity: TicketSeverity
    status: TicketStatus
    message: string
    created_at: string
    account_id: string
    account_name: string
    email: string | null
  }[]
  return rows.map(r => ({ ...r, createdAt: new Date(r.created_at) }))
}

export async function ticketForAdmin(id: string) {
  const [t] = (await listTicketsForAdmin()).filter(x => x.id === id)
  if (!t) return null
  const [full] = await adminDb.select().from(supportTickets).where(eq(supportTickets.id, id))
  const replies = await adminDb.select().from(supportTicketReplies).where(eq(supportTicketReplies.ticketId, id)).orderBy(asc(supportTicketReplies.createdAt))
  return { ...t, page: full.page, tech: full.tech, replies }
}

/** Simone answers: the person gets an email and sees the answer in "Le mie segnalazioni". */
export async function replyToTicket(id: string, body: string, close = false): Promise<ActionResult<null>> {
  const text = body.trim()
  if (text.length < 2) return fail('Scrivi la risposta', 'invalid')
  const t = await ticketForAdmin(id)
  if (!t) return fail('Segnalazione non trovata', 'not_found')
  await adminDb.transaction(async tx => {
    await tx.insert(supportTicketReplies).values({ ticketId: id, author: 'support', body: text.slice(0, 5000) })
    await tx
      .update(supportTickets)
      .set({ status: close ? 'closed' : 'answered', updatedAt: new Date() })
      .where(eq(supportTickets.id, id))
  })
  if (t.email)
    await emailPeople(
      t.account_id,
      [t.email],
      {
        subject: 'Risposta dall’assistenza del CRM',
        title: 'L’assistenza ti ha risposto',
        text: text,
        button: { label: 'Apri le tue segnalazioni', path: '/assistenza' },
      },
      'Ricevi questa email perché hai scritto all’assistenza del CRM.',
    )
  return ok(null)
}

export async function openTicketsCount(): Promise<number> {
  const [r] = await adminDb
    .select({ n: sql<number>`count(*)::int` })
    .from(supportTickets)
    .where(and(eq(supportTickets.status, 'open')))
  return r.n
}
