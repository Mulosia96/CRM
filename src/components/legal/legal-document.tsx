import Link from 'next/link'
import { LEGAL_PAGES, type LegalPageKey } from '@/features/legal/documents'
import { legalPage } from '@/features/legal/read'

/** A legal page of the CRM, readable without signing in. */
export async function LegalDocument({ page }: { page: LegalPageKey }) {
  const { html } = await legalPage(page)
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 md:p-8">
      <nav aria-label="Documenti" className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        {(Object.keys(LEGAL_PAGES) as LegalPageKey[]).map(k => (
          <Link
            key={k}
            href={LEGAL_PAGES[k].path}
            aria-current={k === page ? 'page' : undefined}
            className={k === page ? 'font-medium text-foreground' : 'underline'}
          >
            {LEGAL_PAGES[k].title}
          </Link>
        ))}
      </nav>
      <article className="md-doc rounded-xl border bg-card p-4 md:p-8" dangerouslySetInnerHTML={{ __html: html }} />
    </main>
  )
}
