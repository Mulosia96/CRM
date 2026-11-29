import Link from 'next/link'
import { LEGAL_PAGES, type LegalPageKey } from '@/features/legal/documents'

/** The links to the legal pages, under the sign-in forms and in the settings. */
export function LegalLinks({ className }: { className?: string }) {
  return (
    <nav aria-label="Documenti legali" className={className}>
      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {(Object.keys(LEGAL_PAGES) as LegalPageKey[]).map(k => (
          <li key={k}>
            <Link href={LEGAL_PAGES[k].path} className="underline">
              {LEGAL_PAGES[k].title}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
