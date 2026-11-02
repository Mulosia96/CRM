import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { AuthForm } from '@/components/auth/auth-form'
import { updatePassword } from '../../actions'

export default function NewPasswordPage() {
  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <h1 className="text-xl font-semibold tracking-tight">Scegli una nuova password</h1>
      </CardHeader>
      <CardContent>
        <AuthForm action={updatePassword} submitLabel="Salva la password" withEmail={false} passwordLabel="Nuova password" />
      </CardContent>
    </Card>
  )
}
