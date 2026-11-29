import Link from 'next/link'
import { Search } from 'lucide-react'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { searchGuide } from '@/features/guide/read'
import { GUIDE_PAGES, guideHref, type GuideSlug } from '@/features/guide/sections'

export const metadata = { title: 'Guida' }

export default async function GuidePage({ searchParams }: PageProps<'/guida'>) {
  const { q: raw } = await searchParams
  const q = typeof raw === 'string' ? raw.trim().slice(0, 200) : ''
  const hits = q ? await searchGuide(q, 8) : []
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-6">
      <PageHeader title="Guida del CRM" description="Come si fa ogni cosa, parte per parte. Scrivi una domanda o scegli un argomento." />
      <form role="search" action="/guida" className="flex gap-2">
        <Input name="q" defaultValue={q} aria-label="Cerca nella guida" placeholder="Per esempio: come esporto i contatti" className="h-10" />
        <Button type="submit" className="h-10">
          <Search className="size-4" aria-hidden />
          Cerca
        </Button>
      </form>
      {q && (
        <Panel title={hits.length ? `Risposte per “${q}”` : `Nessuna risposta per “${q}”`}>
          {hits.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Prova con altre parole, oppure{' '}
              <Link href="/assistenza/nuova" className="font-medium text-primary underline-offset-4 hover:underline">
                scrivi all’assistenza
              </Link>
              .
            </p>
          ) : (
            <ul className="space-y-3">
              {hits.map(h => (
                <li key={`${h.slug}-${h.id}`}>
                  <Link href={guideHref(h.slug as GuideSlug, h.id)} className="font-medium text-primary underline-offset-4 hover:underline">
                    {h.heading === h.page ? h.page : `${h.page}: ${h.heading}`}
                  </Link>
                  <p className="text-sm text-muted-foreground">{h.snippet}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
      <ul className="grid gap-3 sm:grid-cols-2">
        {GUIDE_PAGES.map(p => (
          <li key={p.slug}>
            <Link
              href={guideHref(p.slug)}
              className="block h-full rounded-xl border bg-card p-4 outline-none hover:border-ring focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="font-semibold">{p.title}</span>
              <span className="mt-1 block text-sm text-muted-foreground">{p.summary}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
