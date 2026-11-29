import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/layout/page-header'
import { findGuidePage, guidePage } from '@/features/guide/read'
import { GUIDE_PAGES, guideHref } from '@/features/guide/sections'

export async function generateMetadata({ params }: PageProps<'/guida/[slug]'>) {
  const page = findGuidePage((await params).slug)
  return { title: page ? `Guida: ${page.title}` : 'Guida' }
}

export default async function GuideSectionPage({ params }: PageProps<'/guida/[slug]'>) {
  const found = findGuidePage((await params).slug)
  if (!found) notFound()
  const { html, headings } = await guidePage(found.slug)
  // The title is in the page header: the first heading of the file is left out.
  const body = html.replace(/^<h1[^>]*>.*?<\/h1>\n?/, '')
  const toc = headings.filter(h => h.level === 2)
  const at = GUIDE_PAGES.findIndex(p => p.slug === found.slug)
  const next = GUIDE_PAGES[at + 1]
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-6">
      <PageHeader back={{ href: '/guida', label: 'Guida' }} title={found.title} description={found.summary} />
      {toc.length > 2 && (
        <nav aria-label="In questa pagina" className="rounded-xl border bg-card p-4 text-sm">
          <p className="mb-2 font-medium">In questa pagina</p>
          <ul className="grid gap-1 sm:grid-cols-2">
            {toc.map(h => (
              <li key={h.id}>
                <a href={`#${h.id}`} className="text-primary underline-offset-4 hover:underline">
                  {h.text}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <article className="md-doc rounded-xl border bg-card p-4 md:p-8" dangerouslySetInnerHTML={{ __html: body }} />
      <p className="flex flex-wrap justify-between gap-2 text-sm">
        <Link href="/assistenza/nuova" className="text-primary underline-offset-4 hover:underline">
          Non trovi la risposta? Scrivi all’assistenza
        </Link>
        {next && (
          <Link href={guideHref(next.slug)} className="text-primary underline-offset-4 hover:underline">
            Avanti: {next.title}
          </Link>
        )}
      </p>
    </div>
  )
}
