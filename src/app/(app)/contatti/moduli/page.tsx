import { guard } from '@/lib/guard'
import { headers } from 'next/headers'
import { withUserDb } from '@/db/client'
import { can } from '@/features/members/permissions'
import { listForms } from '@/features/sites/forms'
import { listTags } from '@/features/tags/service'
import { listMailingLists } from '@/features/mailing-lists/service'
import { getAppContext } from '@/lib/context'
import { EMPTY_FORM, FormEditor, Snippet } from './form-editor'
import { PageHeader } from '@/components/layout/page-header'
import { SeeNumbers } from '@/components/reports/see-numbers'

export const metadata = { title: 'Moduli per il sito' }

async function crmOrigin(): Promise<string> {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, '')
  const h = await headers()
  return `${h.get('x-forwarded-proto') ?? 'http'}://${h.get('host')}`
}

export default async function FormsPage() {
  const ctx = await getAppContext()
  guard(ctx, 'sites')
  const { forms, tags, lists } = await withUserDb(ctx.userId, async tx => ({
    forms: await listForms(tx, ctx.account.id),
    tags: await listTags(tx, ctx.account.id),
    lists: ctx.account.modules.campaigns ? await listMailingLists(tx, ctx.account.id) : [],
  }))
  const canManage = can(ctx.role, 'sites', 'edit')
  const origin = await crmOrigin()
  const tagOptions = tags.map(t => ({ id: t.id, name: t.name }))
  const listOptions = lists.map(l => ({ id: l.id, name: l.name }))

  return (
    <div className="mx-auto max-w-3xl space-y-8 p-4 md:p-6">
      <PageHeader
        back={{ href: '/contatti', label: 'Contatti' }}
        title={<>Moduli per il sito</>}
        description={
          <>Un modulo di contatto da incollare in qualsiasi sito: chi lo compila arriva tra i contatti, con l’etichetta che scegli e il consenso registrato.</>
        }
      />

      {forms.map(f => (
        <section key={f.id} className="space-y-4 rounded-lg border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">
              {f.name}
              {!f.active && <span className="ml-2 text-sm font-normal text-muted-foreground">(disattivato)</span>}
            </h2>
            {can(ctx.role, 'reports', 'view') && <SeeNumbers template="liste" param="modulo" value={f.name} size="sm" />}
          </div>
          <Snippet code={`<div data-crm-form="${f.id}"></div><script src="${origin}/f/${f.id}" async></script>`} />
          <details>
            <summary className="cursor-pointer text-sm font-medium">{canManage ? 'Modifica' : 'Impostazioni del modulo'}</summary>
            <div className="pt-4">
              <FormEditor
                initial={{ ...f, consentText: f.consentText ?? '', tagId: f.tagId ?? '', listId: f.listId ?? '' }}
                tags={tagOptions}
                lists={listOptions}
                canManage={canManage}
              />
            </div>
          </details>
        </section>
      ))}

      {canManage && (
        <section className="space-y-4 rounded-lg border p-4">
          <h2 className="text-lg font-semibold">Nuovo modulo</h2>
          <FormEditor initial={EMPTY_FORM} tags={tagOptions} lists={listOptions} canManage />
        </section>
      )}
      {!canManage && forms.length === 0 && <p className="text-sm text-muted-foreground">Nessun modulo: solo il titolare può crearne uno.</p>}
    </div>
  )
}
