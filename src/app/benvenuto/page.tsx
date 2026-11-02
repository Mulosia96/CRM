import { redirect } from 'next/navigation'
import { AuthFrame } from '@/components/auth/auth-frame'
import { getUserId } from '@/lib/context'
import { OnboardingWizard } from './onboarding-wizard'

export const metadata = { title: 'Benvenuto' }

export default async function WelcomePage() {
  if (!(await getUserId())) redirect('/accedi')
  return (
    <AuthFrame>
      <OnboardingWizard />
    </AuthFrame>
  )
}
