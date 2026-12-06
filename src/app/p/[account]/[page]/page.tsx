import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PageView } from '@/components/landing/page-view'
import { VisitTracker } from '@/components/landing/tracker'
import type { FormView } from '@/components/landing/islands'
import { formsOf } from '@/features/landing/blocks'
import { cache } from 'react'
import { publicPage as loadPublicPage } from '@/features/landing/service'
import { publicForm } from '@/features/sites/forms'
import { turnstileSiteKey } from '@/features/sites/form-spam'

// The metadata and the page ask for the same page once per request.
const publicPage = cache(loadPublicPage)

// A published landing page (tappa 13, Task 5): drawn on the server, with JavaScript only for the form, the countdown,
// the video and the count of the visits. A page switched off says so; a draft does not exist for visitors.

export async function generateMetadata({ params }: PageProps<'/p/[account]/[page]'>): Promise<Metadata> {
  const { account, page } = await params
  const p = await publicPage(account, page)
  if (!p?.content) return { title: { absolute: 'Pagina non disponibile' }, robots: { index: false } }
  const m = p.content.meta
  return {
    title: { absolute: m.title || p.name },
    description: m.description || undefined,
    robots: m.noindex ? { index: false, follow: false } : undefined,
    openGraph: { title: m.title || p.name, description: m.description || undefined, images: m.shareImage ? [m.shareImage] : undefined, type: 'website' },
  }
}

export default async function PublicLandingPage({ params }: PageProps<'/p/[account]/[page]'>) {
  const { account, page } = await params
  const p = await publicPage(account, page)
  if (!p) notFound()
  if (p.status === 'off' || !p.content)
    return (
      <main className="force-light flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
        <div className="max-w-md space-y-2 text-center">
          <h1 className="text-2xl font-bold">Questa pagina non è più disponibile</h1>
          <p className="text-muted-foreground">{p.brand.name} l’ha tolta. Grazie per essere passato.</p>
        </div>
      </main>
    )
  const forms: Record<string, FormView | undefined> = {}
  for (const id of formsOf(p.content)) {
    const f = await publicForm(id)
    if (f) forms[id] = { id: f.id, fields: f.fields, consentText: f.consentText, requireConsent: f.requireConsentEmail, privacyUrl: f.privacyUrl }
  }
  return (
    <main className="min-h-screen">
      <PageView content={p.content} brand={p.brand} forms={forms} pageId={p.id} turnstileKey={turnstileSiteKey()} />
      <VisitTracker pageId={p.id} />
    </main>
  )
}
