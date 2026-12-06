import Link from 'next/link'
import { notFound } from 'next/navigation'
import { BarChart3 } from 'lucide-react'
import { LandingEditor } from '@/components/landing/landing-editor'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { withUserDb } from '@/db/client'
import { getEmailSettings } from '@/features/email/settings'
import { getPage, publicBase } from '@/features/landing/service'
import { can } from '@/features/members/permissions'
import { listForms } from '@/features/sites/forms'
import { publicFields } from '@/features/sites/form-fields'
import { listCustomFields } from '@/features/custom-fields/service'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { accounts } from '@/db/schema'
import { eq } from 'drizzle-orm'
import { PageActions } from './page-actions'

export const metadata = { title: 'Landing page' }

export default async function LandingEditPage({ params }: PageProps<'/landing/[id]'>) {
  const { id } = await params
  const ctx = await getAppContext()
  guard(ctx, 'sites')
  const data = await withUserDb(ctx.userId, async tx => {
    const page = await getPage(tx, ctx.account.id, id)
    if (!page) return null
    const [forms, custom, style, [acc]] = await Promise.all([
      listForms(tx, ctx.account.id),
      listCustomFields(tx, ctx.account.id, 'contact'),
      getEmailSettings(tx, ctx.account.id),
      tx.select({ slug: accounts.publicSlug, name: accounts.name }).from(accounts).where(eq(accounts.id, ctx.account.id)),
    ])
    return { page, forms, custom, style, acc }
  })
  if (!data) notFound()
  const { page, forms, custom, style, acc } = data
  const defs = custom.map(c => ({ key: c.key, label: c.label, type: c.type, options: c.options }))
  const linkBase = `${publicBase()}/p/${acc?.slug ?? '<la-tua-attivita>'}/`
  const live = page.status === 'published' && acc?.slug ? `${publicBase()}/p/${acc.slug}/${page.slug}` : null
  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/landing', label: 'Landing page' }}
        help="/guida/landing"
        title={page.name}
        actions={
          <Button variant="outline" nativeButton={false} render={<Link href={`/landing/${page.id}/risultati`} />}>
            <BarChart3 aria-hidden />
            Risultati e link
          </Button>
        }
      />
      {live && (
        <p className="text-sm">
          La pagina è online:{' '}
          <a href={live} target="_blank" rel="noopener" className="font-medium break-all underline">
            {live}
          </a>
        </p>
      )}
      <LandingEditor
        page={{
          id: page.id,
          name: page.name,
          slug: page.slug,
          status: page.status,
          draft: page.draft,
          changed: JSON.stringify(page.draft) !== JSON.stringify(page.published),
        }}
        brand={{ name: ctx.account.name, logoUrl: style.logoUrl || null, primaryColor: style.primaryColor, footerText: style.footerText }}
        forms={forms
          .filter(f => f.active)
          .map(f => ({
            id: f.id,
            name: f.name,
            fields: publicFields(f.items, defs),
            consentText: f.consentText,
            requireConsent: f.requireConsentEmail,
            privacyUrl: f.privacyUrl,
          }))}
        linkBase={linkBase}
        canEdit={can(ctx.role, 'sites', 'edit')}
        canPublish={can(ctx.role, 'sites', 'send')}
      />
      {can(ctx.role, 'sites', 'edit') && <PageActions id={page.id} name={page.name} />}
    </div>
  )
}
