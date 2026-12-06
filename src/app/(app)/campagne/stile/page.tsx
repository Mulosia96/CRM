import { PageHeader } from '@/components/layout/page-header'
import { withUserDb } from '@/db/client'
import { getEmailSettings, getSendingRules } from '@/features/email/settings'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { EmailSettingsForm } from './email-settings-form'
import { SendingRulesForm } from './sending-rules-form'

export const metadata = { title: 'Stile delle email' }

export default async function EmailStylePage() {
  const ctx = await getAppContext()
  guard(ctx, 'campaigns')
  const { suspended, rules, ...style } = await withUserDb(ctx.userId, async tx => ({
    ...(await getEmailSettings(tx, ctx.account.id)),
    rules: await getSendingRules(tx, ctx.account.id),
  }))
  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/campagne', label: 'Email e campagne' }}
        title="Stile delle email"
        description="Logo, colore e piè di pagina: si impostano una volta e valgono per ogni email della tua attività."
      />
      {suspended && (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          Gli invii promozionali sono sospesi per troppe segnalazioni di spam. Scrivi all’assistenza per riattivarli.
        </p>
      )}
      <EmailSettingsForm initial={style} canEdit={can(ctx.role, 'campaigns', 'edit')} />
      <SendingRulesForm initial={rules} canEdit={can(ctx.role, 'campaigns', 'edit')} />
    </div>
  )
}
