import Link from 'next/link'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { AuthForm } from '@/components/auth/auth-form'
import { signUp } from '../actions'

export default function SignUpPage() {
  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>Crea il tuo account</CardTitle>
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
