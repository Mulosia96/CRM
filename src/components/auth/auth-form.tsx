'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { AuthFormState } from '@/app/(auth)/actions'

type Props = {
  action: (state: AuthFormState, form: FormData) => Promise<AuthFormState>
  submitLabel: string
  withEmail?: boolean
  withPassword?: boolean
  passwordLabel?: string
  idPrefix?: string
  /** More fields under the password (the acceptance of the terms on sign up). */
  children?: React.ReactNode
}

export function AuthForm({
  action,
  submitLabel,
  withEmail = true,
  withPassword = true,
  passwordLabel = 'Password',
  idPrefix = 'auth',
  children,
}: Props) {
  const [state, formAction, pending] = useActionState(action, {})
  return (
    <form action={formAction} className="space-y-4">
      {withEmail && (
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-email`}>Email</Label>
          <Input id={`${idPrefix}-email`} name="email" type="email" autoComplete="email" required />
        </div>
      )}
      {withPassword && (
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-password`}>{passwordLabel}</Label>
          <Input id={`${idPrefix}-password`} name="password" type="password" autoComplete="current-password" minLength={8} required />
        </div>
      )}
      {children}
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state.message && (
        <p role="status" className="text-sm text-muted-foreground">
          {state.message}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? 'Un momento…' : submitLabel}
      </Button>
    </form>
  )
}
