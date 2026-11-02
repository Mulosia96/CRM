import Link from 'next/link'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { AuthForm } from '@/components/auth/auth-form'
import { signUp } from '../actions'

export default function SignUpPage() {
  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <h1 className="text-xl font-semibold tracking-tight">Crea il tuo account</h1>
        <CardDescription>Ti servono solo email e password. Il resto lo configuriamo insieme.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <AuthForm action={signUp} submitLabel="Crea account" passwordLabel="Password (almeno 8 caratteri)" />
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
