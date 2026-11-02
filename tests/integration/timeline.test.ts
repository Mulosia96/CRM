import { grantFor } from '@/features/members/permissions'
import { beforeEach, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { auditLog, roles } from '@/db/schema'
import { recordAudit } from '@/features/audit/record'
import { createContactFor } from '@/features/contacts/service'
import { setMemberRoleFor } from '@/features/members/roles'
import { addMember } from '@/features/members/service'
import { addNoteFor, deleteNoteFor, listTimeline } from '@/features/timeline/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb, memberWithRole } from './helpers'

let ctx: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
})

async function newContact() {
  const r = await createContactFor(ctx, { firstName: 'Mario' })
  if (!r.ok) throw new Error(r.error)
  return r.data.id
}

const timeline = (id: string) => withUserDb(ctx.userId, tx => listTimeline(tx, ctx.accountId, 'contact', id))

test('createContact records kind=created', async () => {
  const id = await newContact()
  const { items } = await timeline(id)
  expect(items.map(i => i.kind)).toEqual(['created'])
})

test('addNote appears newest first', async () => {
  const id = await newContact()
  await addNoteFor(ctx, 'contact', id, 'Prima nota')
  await addNoteFor(ctx, 'contact', id, 'Seconda nota')
  const { items } = await timeline(id)
  expect(items.filter(i => i.kind === 'note').map(i => i.data.text)).toEqual(['Seconda nota', 'Prima nota'])
})

test('empty note is refused', async () => {
  const id = await newContact()
  expect(await addNoteFor(ctx, 'contact', id, '   ')).toMatchObject({ ok: false, code: 'invalid' })
})

test('timeline pages by 20 with a cursor', async () => {
  const id = await newContact()
  for (let i = 0; i < 25; i++) await addNoteFor(ctx, 'contact', id, `Nota ${i}`)
  const first = await timeline(id)
  expect(first.items).toHaveLength(20)
  expect(first.nextCursor).not.toBeNull()
  const second = await withUserDb(ctx.userId, tx => listTimeline(tx, ctx.accountId, 'contact', id, first.nextCursor!))
  expect(second.items).toHaveLength(6)
  expect(second.nextCursor).toBeNull()
})

test('collaborator cannot delete a note written by someone else', async () => {
  const id = await newContact()
  const note = await addNoteFor(ctx, 'contact', id, 'Del titolare')
  if (!note.ok) throw new Error('note')
  const c = await createTestUser()
  await memberWithRole(ctx.accountId, c.userId, 'collaboratore')
  const collab: ServiceCtx = { userId: c.userId, accountId: ctx.accountId, role: grantFor('collaboratore') }
  expect(await deleteNoteFor(collab, note.data.id)).toMatchObject({ ok: false, code: 'forbidden' })
})

test('collaborator does not see the audit log', async () => {
  await withUserDb(ctx.userId, tx => recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'export' }))
  const c = await createTestUser()
  await memberWithRole(ctx.accountId, c.userId, 'collaboratore')
  expect(await withUserDb(c.userId, tx => tx.select().from(auditLog))).toEqual([])
  expect(await withUserDb(ctx.userId, tx => tx.select().from(auditLog))).toHaveLength(1)
})

test('member invites and role changes are written to the audit log', async () => {
  const other = await createTestUser()
  await addMember(ctx, other.email, await presetRole(ctx.accountId, 'collaboratore'))
  await setMemberRoleFor(ctx, other.userId, await presetRole(ctx.accountId, 'titolare'))
  const rows = await adminDb.select().from(auditLog).where(eq(auditLog.accountId, ctx.accountId))
  expect(rows.map(r => r.action).sort()).toEqual(['member_invited', 'member_role_changed'])
})

async function presetRole(accountId: string, preset: string): Promise<string> {
  const [r] = await adminDb
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.accountId, accountId), eq(roles.preset, preset as never)))
  return r.id
}
