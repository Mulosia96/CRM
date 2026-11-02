'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import { Input } from '@/components/ui/input'

/** Search box for a list: updates ?q= in the URL (the page reloads its rows on the server). */
export function ListSearch({ placeholder }: { placeholder: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [value, setValue] = useState(params.get('q') ?? '')

  useEffect(() => {
    const current = params.get('q') ?? ''
    if (value === current) return
    const id = setTimeout(() => {
      const next = new URLSearchParams(params)
      if (value) next.set('q', value)
      else next.delete('q')
      next.delete('pagina')
      router.replace(`${pathname}?${next.toString()}`)
    }, 300)
    return () => clearTimeout(id)
  }, [value, params, pathname, router])

  return (
    <div className="relative max-w-sm flex-1">
      <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input type="search" aria-label={placeholder} placeholder={placeholder} className="pl-8" value={value} onChange={e => setValue(e.target.value)} />
    </div>
  )
}

export function Pagination({ page, pageSize, total }: { page: number; pageSize: number; total: number }) {
  const pathname = usePathname()
  const params = useSearchParams()
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const href = (p: number) => {
    const next = new URLSearchParams(params)
    next.set('pagina', String(p))
    return `${pathname}?${next.toString()}`
  }
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1
  const to = Math.min(page * pageSize, total)
  return (
    <nav aria-label="Pagine" className="flex items-center justify-between text-sm text-muted-foreground">
      <span>
        {from}–{to} di {total}
      </span>
      <span className="flex gap-3">
        {page > 1 ? (
          <Link
            href={href(page - 1)}
            className="rounded-md font-medium text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            ← Precedenti
          </Link>
        ) : (
          <span aria-hidden className="opacity-50">
            ← Precedenti
          </span>
        )}
        {page < pages ? (
          <Link
            href={href(page + 1)}
            className="rounded-md font-medium text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            Successivi →
          </Link>
        ) : (
          <span aria-hidden className="opacity-50">
            Successivi →
          </span>
        )}
      </span>
    </nav>
  )
}
