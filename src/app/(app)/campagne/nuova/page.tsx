import { eq } from 'drizzle-orm'
import { PageHeader } from '@/components/layout/page-header'
import { withUserDb } from '@/db/client'
import { accounts } from '@/db/schema'
import { listTemplates } from '@/features/email/templates-saved'
import { templateKindFor, templatesFor } from '@/features/email/templates'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { TemplateGallery } from './template-gallery'

export const metadata = { title: 'Nuova campagna' }

/** Where a campaign starts: a template of the business, a ready-made one (its family first), or an empty email. */
export default async function NewCampaignPage({ searchParams }: PageProps<'/campagne/nuova'>) {
  const ctx = await getAppContext()
  guard(ctx, 'campaigns', 'edit')
  const { evento } = await searchParams
  const { saved, account } = await withUserDb(ctx.userId, async tx => ({
    saved: await listTemplates(tx, ctx.account.id),
    account: (await tx.select({ businessType: accounts.businessType, sellsTo: accounts.sellsTo }).from(accounts).where(eq(accounts.id, ctx.account.id)))[0],
  }))
  const ready = templatesFor(account?.businessType ?? null, account?.sellsTo ?? null)
  const mine = templateKindFor(account?.businessType ?? null, account?.sellsTo ?? null)
  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/campagne', label: 'Tutte le campagne' }}
        title="Nuova campagna"
        description="Scegli da dove partire: potrai cambiare tutto dopo."
      />
      <TemplateGallery
        eventId={typeof evento === 'string' ? evento : undefined}
        saved={saved.map(t => ({ id: t.id, name: t.name, subject: t.content.subject }))}
        ready={ready.map(t => ({ key: t.key, name: t.name, subject: t.content.subject, mine: t.kind === mine }))}
      />
    </div>
  )
}
