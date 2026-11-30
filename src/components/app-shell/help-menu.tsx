'use client'

import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { CircleHelp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

export const LAST_ERROR_KEY = 'crm:last-error'

/** "Aiuto" in the top bar (plan tappa 8, Task 10): the guide, the help chat (tappa 9), writing to the support, the person's own requests. */
export function HelpMenu() {
  const router = useRouter()
  const pathname = usePathname()
  // The last error of the page, offered (with consent) in a request to the support.
  useEffect(() => {
    const keep = (message: string) => {
      try {
        sessionStorage.setItem(LAST_ERROR_KEY, `${new Date().toISOString()} ${message}`.slice(0, 500))
      } catch {}
    }
    const onError = (e: ErrorEvent) => keep(e.message)
    const onRejection = (e: PromiseRejectionEvent) => keep(e.reason instanceof Error ? e.reason.message : String(e.reason))
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    return () => {
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRejection)
    }
  }, [])
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="sm" />}>
        <CircleHelp className="size-5" aria-hidden />
        <span className="hidden sm:inline">Aiuto</span>
        <span className="sr-only sm:hidden">Aiuto</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => router.push('/guida')}>Guida del CRM</DropdownMenuItem>
        <DropdownMenuItem onClick={() => router.push(`/aiuto?da=${encodeURIComponent(pathname)}`)}>Chiedi all’aiuto</DropdownMenuItem>
        <DropdownMenuItem onClick={() => router.push(`/assistenza/nuova?da=${encodeURIComponent(pathname)}`)}>Scrivi all’assistenza</DropdownMenuItem>
        <DropdownMenuItem onClick={() => router.push('/assistenza')}>Le mie segnalazioni</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
