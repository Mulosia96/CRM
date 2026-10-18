import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { AuthForm } from '@/components/auth/auth-form'
import { updatePassword } from '../../actions'

export default function NewPasswordPage() {
  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>Scegli una nuova password</CardTitle>
      </CardHeader>
      <CardContent>
        <AuthForm action={updatePassword} submitLabel="Salva la password" withEmail={false} passwordLabel="Nuova password" />
      </CardContent>
    </Card>
  )
}
