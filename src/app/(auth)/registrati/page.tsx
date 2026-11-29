import Link from 'next/link'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { AuthForm } from '@/components/auth/auth-form'
import { signUp } from '../actions'

export default function SignUpPage() {
  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <h1 className="text-xl font-semibold tracking-tight">Crea il tuo account</h1>
        <CardDescription>Ti servono solo email e password. Provi tutto gratis per 14 giorni, senza carta.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <AuthForm action={signUp} submitLabel="Crea account" passwordLabel="Password (almeno 8 caratteri)">
          <div className="flex items-start gap-2 text-sm">
            <input id="auth-accept" name="accept" type="checkbox" required className="mt-1 size-4 accent-primary" />
            <label htmlFor="auth-accept">
              Accetto le{' '}
              <Link href="/condizioni" target="_blank" className="underline">
                condizioni del servizio
              </Link>{' '}
              e l’
              <Link href="/accordo-dati" target="_blank" className="underline">
                accordo per il trattamento dei dati
              </Link>{' '}
              dei miei clienti. Ho letto l’
              <Link href="/privacy" target="_blank" className="underline">
                informativa privacy
              </Link>
              .
            </label>
          </div>
        </AuthForm>
        <p className="text-sm">
          Hai già un account?{' '}
          <Link href="/accedi" className="underline">
            Entra
          </Link>
        </p>
      </CardContent>
    </Card>
  )
}
