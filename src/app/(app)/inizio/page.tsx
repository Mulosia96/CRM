import { getAppContext } from '@/lib/context'

export const metadata = { title: 'Inizio' }

export default async function HomePage() {
  const ctx = await getAppContext()
  return (
    <div className="space-y-2 p-4">
      <h1 className="text-2xl font-semibold">Ciao!</h1>
      <p className="text-muted-foreground">Questo è il CRM di {ctx.account.name}.</p>
    </div>
  )
}
