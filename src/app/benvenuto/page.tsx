import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/context'
import { OnboardingWizard } from './onboarding-wizard'

export const metadata = { title: 'Benvenuto' }

export default async function WelcomePage() {
  if (!(await getUserId())) redirect('/accedi')
  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted/40 p-4">
      <OnboardingWizard />
    </main>
  )
}
