import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { AuthForm } from '@/components/auth/auth-form'
import { sendPasswordReset } from '../../actions'

export default function ForgotPasswordPage() {
  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>Password dimenticata</CardTitle>
        <CardDescription>Ti mandiamo un link per sceglierne una nuova.</CardDescription>
      </CardHeader>
      <CardContent>
        <AuthForm action={sendPasswordReset} submitLabel="Manda il link" withPassword={false} />
      </CardContent>
    </Card>
  )
}
