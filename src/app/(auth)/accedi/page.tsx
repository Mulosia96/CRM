import Link from 'next/link'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { AuthForm } from '@/components/auth/auth-form'
import { sendMagicLink, signIn } from '../actions'

export default async function SignInPage({ searchParams }: PageProps<'/accedi'>) {
  const { errore } = await searchParams
  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <h1 className="text-xl font-semibold tracking-tight">Entra nel CRM</h1>
        <CardDescription>Usa la tua email e la password.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {errore === 'link' && (
          <p role="alert" className="text-sm text-destructive">
            Il link non è più valido. Riprova.
          </p>
        )}
        <AuthForm action={signIn} submitLabel="Entra" idPrefix="login" />
        <div className="space-y-3 border-t pt-4">
          <p className="text-sm text-muted-foreground">Oppure ricevi un link per entrare senza password:</p>
          <AuthForm action={sendMagicLink} submitLabel="Mandami un link per entrare" withPassword={false} idPrefix="link" />
        </div>
        <div className="flex justify-between text-sm">
          <Link href="/password/dimenticata" className="underline">
            Password dimenticata
          </Link>
          <Link href="/registrati" className="underline">
            Crea un account
          </Link>
        </div>
      </CardContent>
    </Card>
  )
}
