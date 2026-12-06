import { redirect } from 'next/navigation'

/** The summary is now step 5 of the draft (plan tappa 11, Task 2): old links still work. */
export default async function SummaryPage({ params }: PageProps<'/campagne/[id]/riepilogo'>) {
  const { id } = await params
  redirect(`/campagne/${encodeURIComponent(id)}/modifica?passo=5`)
}
