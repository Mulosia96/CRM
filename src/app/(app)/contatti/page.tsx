import { ListPage } from '@/components/app-shell/list-page'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'

export const metadata = { title: 'Contatti' }

export default async function ContactsPage() {
  const ctx = await getAppContext()
  return (
    <ListPage title="Contatti" newHref="/contatti/nuovo" importHref="/importa?tipo=persone" canExport={can(ctx.role, 'export')}>
      <p className="text-muted-foreground">Ancora nessun contatto.</p>
    </ListPage>
  )
}
