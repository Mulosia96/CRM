import type { CSSProperties } from 'react'
import { videoOf, type LandingContent, type PageBlock, type Section } from '@/features/landing/blocks'
import { sanitizeTextHtml } from '@/features/email/sanitize'
import { contrastRatio } from '@/lib/contrast'
import { cn } from '@/lib/utils'
import { Countdown, LandingForm, VideoEmbed, type FormView } from './islands'

// A landing page drawn from its sections (tappa 13, choice 2A). The same component draws the public page on the
// server and the preview in the editor; the columns follow the width of the page (container queries), so the
// preview "Telefono" stacks them as a real phone does.

export type PageBrand = { name: string; logoUrl: string | null; primaryColor: string; footerText: string }

/** Black or white on the colour of the business, whichever reads better (always at least 4.5:1). */
export function onColor(hex: string): string {
  return contrastRatio('#ffffff', hex) >= contrastRatio('#000000', hex) ? '#ffffff' : '#000000'
}

const SECTION_CLASS: Record<Section['background'], string> = {
  light: 'bg-background text-foreground',
  dark: 'bg-foreground text-background',
  brand: '',
  image: 'bg-cover bg-center text-white',
}

const COLS: Record<number, string> = { 1: '', 2: '@2xl:grid-cols-2', 3: '@2xl:grid-cols-3' }
const ALIGN = { left: 'text-left', center: 'text-center', right: 'text-right' } as const
const JUSTIFY = { left: 'justify-start', center: 'justify-center', right: 'justify-end' } as const
const SPACE = { s: 'h-4', m: 'h-10', l: 'h-20' } as const

type Props = {
  content: LandingContent
  brand: PageBrand
  forms: Record<string, FormView | undefined>
  pageId?: string
  preview?: boolean
  turnstileKey?: string | null
  now?: number
}

export function PageView({ content, brand, forms, pageId, preview, turnstileKey, now }: Props) {
  const primary = content.primaryColor || brand.primaryColor
  const style = { '--lp-brand': primary, '--lp-on-brand': onColor(primary) } as CSSProperties
  // The first form of the page is where the buttons "#modulo" go.
  const firstForm = content.sections.flatMap(s => s.columns.flat()).find(b => b.type === 'form' && b.formId)?.id
  const ctx: BlockCtx = { brand, forms, pageId, preview, turnstileKey, now, firstForm }
  return (
    <div className="@container force-light bg-background text-foreground" style={style}>
      {content.sections.map(s => (
        <section
          key={s.id}
          className={cn('px-4 py-10 @2xl:px-8 @2xl:py-16', SECTION_CLASS[s.background])}
          style={
            s.background === 'brand'
              ? { background: 'var(--lp-brand)', color: 'var(--lp-on-brand)' }
              : s.background === 'image' && s.imageUrl
                ? { backgroundImage: `linear-gradient(rgb(0 0 0 / 0.6), rgb(0 0 0 / 0.6)), url("${encodeURI(s.imageUrl)}")`, backgroundColor: '#000' }
                : undefined
          }
        >
          <div className={cn('mx-auto grid max-w-5xl gap-8', COLS[s.columns.length])}>
            {s.columns.map((col, i) => (
              <div key={i} className="min-w-0 space-y-4">
                {col.map(b => (
                  <Block key={b.id} b={b} ctx={ctx} dark={s.background !== 'light'} />
                ))}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

type BlockCtx = {
  brand: PageBrand
  forms: Record<string, FormView | undefined>
  pageId?: string
  preview?: boolean
  turnstileKey?: string | null
  now?: number
  firstForm?: string
}

function Block({ b, ctx, dark }: { b: PageBlock; ctx: BlockCtx; dark: boolean }) {
  switch (b.type) {
    case 'heading': {
      const H = `h${b.level}` as 'h1' | 'h2' | 'h3'
      const size = b.level === '1' ? 'text-3xl @2xl:text-5xl' : b.level === '2' ? 'text-2xl @2xl:text-3xl' : 'text-xl'
      return <H className={cn('font-bold tracking-tight text-balance', size, ALIGN[b.align])}>{b.text}</H>
    }
    case 'text':
      return (
        <div
          className={cn('space-y-3 text-lg leading-relaxed [&_a]:underline', ALIGN[b.align])}
          dangerouslySetInnerHTML={{ __html: sanitizeTextHtml(b.html) }}
        />
      )
    case 'image':
      if (!b.url) return ctx.preview ? <p className="rounded border border-dashed p-6 text-center text-sm">Immagine da caricare</p> : null
      // eslint-disable-next-line @next/next/no-img-element -- images of the business, any https address
      return <img src={b.url} alt={b.alt} loading="lazy" className={cn('mx-auto h-auto rounded-lg', b.width === 'half' ? 'w-1/2' : 'w-full')} />
    case 'button':
      return (
        <div className={cn('flex', JUSTIFY[b.align])}>
          <a
            href={b.href}
            className={cn(
              'inline-block rounded-lg px-6 py-3 text-lg font-semibold no-underline outline-none focus-visible:ring-4 focus-visible:ring-ring',
              dark && 'ring-2 ring-current',
            )}
            style={{ background: 'var(--lp-brand)', color: 'var(--lp-on-brand)' }}
          >
            {b.label}
          </a>
        </div>
      )
    case 'video': {
      const v = videoOf(b.url)
      return v ? <VideoEmbed provider={v.provider} id={v.id} title={b.title} /> : ctx.preview ? <p className="text-sm">Incolla il link del video</p> : null
    }
    case 'form': {
      const f = b.formId ? ctx.forms[b.formId] : undefined
      if (!f) return ctx.preview ? <p className="rounded border border-dashed p-6 text-center text-sm">Scegli il modulo da mostrare</p> : null
      return (
        <LandingForm form={f} button={b.button} pageId={ctx.pageId} preview={ctx.preview} anchor={b.id === ctx.firstForm} turnstileKey={ctx.turnstileKey} />
      )
    }
    case 'countdown':
      return <Countdown target={b.until} label={b.label} ended={b.ended} initialNow={ctx.now} />
    case 'reviews':
      return (
        <ul className="grid gap-4" aria-label="Recensioni">
          {b.items.map((r, i) => (
            <li key={i} className="rounded-lg bg-card p-4 text-left text-card-foreground">
              <p aria-label={`${r.stars} stelle su 5`} className="tracking-widest">
                <span aria-hidden>{'★'.repeat(r.stars) + '☆'.repeat(5 - r.stars)}</span>
              </p>
              <blockquote className="mt-2">“{r.text}”</blockquote>
              <p className="mt-2 text-sm font-semibold">{r.name}</p>
            </li>
          ))}
        </ul>
      )
    case 'spacer':
      return <div aria-hidden className={SPACE[b.size]} />
    case 'divider':
      return <hr className="border-current/30" />
    case 'logo':
      return ctx.brand.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- the logo of the business
        <img src={ctx.brand.logoUrl} alt={ctx.brand.name} className="mx-auto h-16 w-auto" />
      ) : (
        <p className="text-center text-2xl font-bold">{ctx.brand.name}</p>
      )
    case 'footer':
      return (
        <footer className="space-y-1 text-center text-sm">
          <p className="font-semibold">{ctx.brand.name}</p>
          {(b.text || ctx.brand.footerText) && <p className="whitespace-pre-line">{b.text || ctx.brand.footerText}</p>}
        </footer>
      )
  }
}
