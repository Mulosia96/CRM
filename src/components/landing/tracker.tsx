'use client'

import { useEffect, useState } from 'react'

// Visits of a landing page (tappa 13, choice 4A+B): every opening is counted without cookies; only a visitor who
// says yes on the banner gets a cookie, which tells a returning person from a new one. "No" is remembered with a
// technical cookie that counts nothing.

const CHOICE = 'crm_lp_scelta'
const seenCookie = (pageId: string) => `crm_lp_${pageId.replace(/-/g, '').slice(0, 16)}`

function readCookie(name: string): string | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`))
  return m ? decodeURIComponent(m[1]) : null
}
function writeCookie(name: string, value: string) {
  document.cookie = `${name}=${encodeURIComponent(value)}; Max-Age=${60 * 60 * 24 * 365}; Path=/p; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`
}

function send(pageId: string, kind: 'visit' | 'person' | 'visit_person') {
  const q = new URLSearchParams(location.search)
  const body = JSON.stringify({ pageId, kind, source: q.get('utm_source') ?? '', content: q.get('utm_content') ?? '' })
  if (navigator.sendBeacon?.(`/api/pagine/visita`, new Blob([body], { type: 'application/json' }))) return
  void fetch('/api/pagine/visita', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {})
}

export function VisitTracker({ pageId }: { pageId: string }) {
  const [ask, setAsk] = useState(false)
  useEffect(() => {
    const choice = readCookie(CHOICE)
    const seen = choice === 'si' && readCookie(seenCookie(pageId))
    if (choice === 'si' && !seen) writeCookie(seenCookie(pageId), '1')
    send(pageId, choice === 'si' && !seen ? 'visit_person' : 'visit')
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the banner depends on a cookie, known only in the browser
    if (!choice) setAsk(true)
  }, [pageId])

  if (!ask) return null
  return (
    <div role="region" aria-label="Cookie" className="force-light fixed inset-x-0 bottom-0 z-50 border-t bg-card p-4 text-card-foreground shadow-lg">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-3">
        <p className="min-w-60 flex-1 text-sm">
          Contiamo le visite di questa pagina senza cookie. Se sei d’accordo, usiamo un cookie solo per sapere se sei già passato di qui: niente pubblicità,
          niente dati a terzi.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            className="rounded-lg border border-input px-4 py-2 text-sm font-semibold outline-none focus-visible:ring-4 focus-visible:ring-ring"
            onClick={() => {
              writeCookie(CHOICE, 'no')
              setAsk(false)
            }}
          >
            No, grazie
          </button>
          <button
            type="button"
            className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground outline-none focus-visible:ring-4 focus-visible:ring-ring"
            onClick={() => {
              writeCookie(CHOICE, 'si')
              writeCookie(seenCookie(pageId), '1')
              send(pageId, 'person')
              setAsk(false)
            }}
          >
            Va bene
          </button>
        </div>
      </div>
    </div>
  )
}
