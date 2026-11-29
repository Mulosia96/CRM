import Link from 'next/link'
import { redirect } from 'next/navigation'
import { AuthFrame } from '@/components/auth/auth-frame'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { withUserDb } from '@/db/client'
import { missingAcceptances } from '@/features/legal/acceptance'
import { LEGAL_CHANGES, LEGAL_PAGES } from '@/features/legal/documents'
import { getAppContext } from '@/lib/context'
import { AcceptForm } from './accept-form'

export const metadata = { title: 'Condizioni del servizio' }

/** The owner accepts the terms and the data agreement before using the CRM (plan tappa 8, Task 2). */
export default async function AcceptPage() {
  const ctx = await getAppContext()
  if (!ctx.role.owner) redirect('/inizio')
  const missing = await withUserDb(ctx.userId, tx => missingAcceptances(tx, ctx.account.id))
  if (missing.length === 0) redirect('/inizio')
  return (
    <AuthFrame legal>
      <Card className="w-full max-w-md">
        <CardHeader>
          <h1 className="text-xl font-semibold tracking-tight">Prima di cominciare</h1>
          <CardDescription>Per usare il CRM per {ctx.account.name} serve il tuo sì, come titolare, a questi documenti:</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul className="space-y-2 text-sm">
            {missing.map(d => (
              <li key={d}>
                <Link href={LEGAL_PAGES[d].path} target="_blank" className="font-medium underline">
                  {LEGAL_PAGES[d].title}
                </Link>
                {LEGAL_CHANGES[d] && <span className="block text-muted-foreground">Cosa cambia: {LEGAL_CHANGES[d]}</span>}
              </li>
            ))}
          </ul>
          <AcceptForm />
        </CardContent>
      </Card>
    </AuthFrame>
  )
}
