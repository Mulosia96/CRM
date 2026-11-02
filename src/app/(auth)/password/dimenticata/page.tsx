import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { AuthForm } from '@/components/auth/auth-form'
import { sendPasswordReset } from '../../actions'

export default function ForgotPasswordPage() {
  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <h1 className="text-xl font-semibold tracking-tight">Password dimenticata</h1>
        <CardDescription>Ti mandiamo un link per sceglierne una nuova.</CardDescription>
      </CardHeader>
      <CardContent>
        <AuthForm action={sendPasswordReset} submitLabel="Manda il link" withPassword={false} />
      </CardContent>
    </Card>
  )
}
