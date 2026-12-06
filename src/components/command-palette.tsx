'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { globalSearch, type GlobalSearchResult } from '@/features/search/actions'
import { cn } from '@/lib/utils'
import type { ThemeChoice } from '@/db/schema'
import { useThemeChoice } from './app-shell/theme-switch'

type Item = { key: string; group: string; title: string; subtitle?: string; href?: string; theme?: ThemeChoice }

const GROUP_LABEL: Record<string, string> = {
  action: 'Azioni',
  contact: 'Persone',
  company: 'Aziende',
  segment: 'Segmenti',
  order: 'Ordini',
  deal: 'Trattative',
  quote: 'Preventivi',
  product: 'Prodotti',
  task: 'Attività',
  campaign: 'Campagne',
  automation: 'Automazioni',
  list: 'Mailing list',
  event: 'Eventi',
  dashboard: 'Dashboard',
  report: 'Report',
  guide: 'Guida',
}

function toItems(r: GlobalSearchResult): Item[] {
  return [
    ...r.actions.map(a => ({ key: `a-${a.id}`, group: 'action', title: a.label, href: a.href, theme: a.theme })),
    ...r.results.map(x => ({ key: `${x.type}-${x.id}`, group: x.type, title: x.title, subtitle: x.subtitle, href: x.href })),
    ...r.guide.map(g => ({
      key: `g-${g.slug}-${g.id}`,
      group: 'guide',
      title: g.heading === g.page ? g.page : `${g.page}: ${g.heading}`,
      subtitle: g.snippet,
      href: `/guida/${g.slug}${g.id ? `#${g.id}` : ''}`,
    })),
  ]
}

/** One search for data and actions (design §5.3): header bar on PC, icon on phones, Ctrl+K anywhere. */
export function CommandPalette() {
  const router = useRouter()
  const { choose } = useThemeChoice()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [items, setItems] = useState<Item[]>([])
  const [active, setActive] = useState(0)
  const requestId = useRef(0)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (q.trim().length < 2) return
    const id = ++requestId.current
    const timer = setTimeout(async () => {
      const r = await globalSearch(q)
      // Ignore answers to older keystrokes.
      if (r.ok && id === requestId.current) {
        setItems(toItems(r.data))
        setActive(0)
      }
    }, 200)
    return () => clearTimeout(timer)
  }, [q])

  function go(item: Item | undefined) {
    if (!item) return
    setOpen(false)
    setQ('')
    setItems([])
    if (item.theme) choose(item.theme)
    else if (item.href) router.push(item.href)
  }

  const shown = q.trim().length >= 2 ? items : []
  // ⌘K on a Mac, Ctrl K elsewhere (decided after mount, the server does not know the computer).
  const [shortcut, setShortcut] = useState('Ctrl K')
  // eslint-disable-next-line react-hooks/set-state-in-effect -- known only in the browser
  useEffect(() => setShortcut(/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'), [])

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hidden h-10 w-full max-w-lg items-center gap-2 rounded-lg border bg-card px-3 text-sm text-muted-foreground outline-none hover:border-ring focus-visible:ring-2 focus-visible:ring-ring md:flex"
      >
        <Search className="size-4" aria-hidden />
        <span className="flex-1 text-left">Cerca o scrivi un’azione</span>
        <kbd className="rounded-md border bg-background px-1.5 text-xs">{shortcut}</kbd>
      </button>
      <Button variant="ghost" size="icon" className="md:hidden" aria-label="Cerca" onClick={() => setOpen(true)}>
        <Search className="size-5" aria-hidden />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="top-[15%] translate-y-0 p-0 sm:max-w-lg" showCloseButton={false}>
          <DialogTitle className="sr-only">Cerca</DialogTitle>
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="size-4 text-muted-foreground" aria-hidden />
            <input
              autoFocus
              aria-label="Cerca persone, aziende, segmenti o azioni"
              placeholder="Nome, email, telefono, partita IVA, ordine o cosa vuoi fare"
              className="h-12 flex-1 bg-transparent text-sm outline-none"
              value={q}
              onChange={e => setQ(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  setActive(a => Math.min(a + 1, shown.length - 1))
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  setActive(a => Math.max(a - 1, 0))
                } else if (e.key === 'Enter') {
                  e.preventDefault()
                  go(shown[active])
                }
              }}
            />
          </div>
          <div className="max-h-[60vh] overflow-y-auto p-2" role="listbox" aria-label="Risultati">
            {q.trim().length < 2 && <p className="p-3 text-sm text-muted-foreground">Scrivi almeno due lettere.</p>}
            {q.trim().length >= 2 && shown.length === 0 && <p className="p-3 text-sm text-muted-foreground">Nessun risultato.</p>}
            {shown.map((item, i) => (
              <div key={item.key}>
                {(i === 0 || shown[i - 1].group !== item.group) && (
                  <p className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">{GROUP_LABEL[item.group]}</p>
                )}
                <button
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => go(item)}
                  className={cn('flex w-full flex-col items-start rounded-md px-2 py-1.5 text-left text-sm', i === active && 'bg-accent')}
                >
                  <span>{item.title}</span>
                  {item.subtitle && <span className="text-xs text-muted-foreground">{item.subtitle}</span>}
                </button>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
