import { ContactForm, EMPTY_CONTACT } from '@/components/contacts/contact-form'

export const metadata = { title: 'Nuovo contatto' }

export default function NewContactPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <h1 className="text-2xl font-semibold">Nuovo contatto</h1>
      <ContactForm initial={EMPTY_CONTACT} />
    </div>
  )
}
