import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/layout/page-header'
import { withUserDb } from '@/db/client'
import { getAutomation } from '@/features/automations/service'
import { flatten, type Step } from '@/features/automations/schema'
import type { Block } from '@/features/email/blocks'
import { cleanBlocks } from '@/features/email/sanitize'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { AutomationEmailEditor } from './automation-email-editor'
import { linkablePages } from '@/features/landing/service'
import { assistantStateFor } from '@/features/ai/state'

export const metadata = { title: 'Email dell’automazione' }

const UUID = /^[0-9a-f-]{36}$/i

/** One email of an automation, written in the same block editor of the campaigns. */
export default async function AutomationEmailPage({ params }: PageProps<'/automazioni/[id]/email/[emailId]'>) {
  const { id, emailId } = await params
  if (!UUID.test(id) || !UUID.test(emailId)) notFound()
  const ctx = await getAppContext()
  guard(ctx, 'automations')
  const found = await withUserDb(ctx.userId, tx => getAutomation(tx, ctx.account.id, id))
  const email = found?.emails.find(e => e.id === emailId)
  if (!found || !email) notFound()
  const pages = can(ctx.role, 'sites', 'view') ? await withUserDb(ctx.userId, tx => linkablePages(tx, ctx.account.id)) : []
  const assistant = await assistantStateFor({ accountId: ctx.account.id, role: ctx.role })
  const used = flatten(found.automation.steps as Step[]).some(s => s.type === 'email' && s.emailId === emailId)
  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: `/automazioni/${id}`, label: found.automation.name }}
        title={email.name}
        description="Un’email dell’automazione: parte da sola quando una persona arriva al suo passo."
      />
      <AutomationEmailEditor
        automationId={id}
        emailId={emailId}
        name={email.name}
        initial={{ subject: email.subject, preheader: email.preheader ?? '', blocks: cleanBlocks(email.blocks as Block[]) }}
        canEdit={can(ctx.role, 'automations', 'edit')}
        canTest={can(ctx.role, 'campaigns', 'edit')}
        ai={assistant.show}
        used={used}
        pages={pages}
      />
    </div>
  )
}
