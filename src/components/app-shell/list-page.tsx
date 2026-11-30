import Link from 'next/link'
import { Download, Plus, Upload } from 'lucide-react'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'

type Props = {
  title: string
  description?: string
  /** The guide page for this list ("Come funziona?"). */
  help?: string
  newHref?: string
  importHref?: string
  /** Export control. When omitted a disabled button is shown, so the action is always where people expect it. */
  exportControl?: React.ReactNode
  canExport: boolean
  filters?: React.ReactNode
  bulkActions?: React.ReactNode
  /** Links to the settings of this part (tappa 10: the settings live next to their part). */
  extraActions?: React.ReactNode
  children: React.ReactNode
}

/**
 * Every list page has the same header: title, then "Nuovo", "Importa" and "Esporta"
 * always visible (design §8). On narrow screens they stay visible as compact buttons.
 */
export function ListPage({ title, description, help, newHref, importHref, exportControl, canExport, filters, bulkActions, extraActions, children }: Props) {
  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <PageHeader
        title={title}
        description={description}
        help={help}
        actions={
          <>
            {newHref && (
              <Button size="sm" nativeButton={false} render={<Link href={newHref} />}>
                <Plus aria-hidden />
                Nuovo
              </Button>
            )}
            {importHref && (
              <Button size="sm" variant="outline" nativeButton={false} render={<Link href={importHref} />}>
                <Upload aria-hidden />
                Importa
              </Button>
            )}
            {canExport && exportControl ? (
              exportControl
            ) : (
              <Button size="sm" variant="outline" disabled title={canExport ? 'Esportazione non disponibile qui' : 'Il tuo ruolo non può esportare'}>
                <Download aria-hidden />
                Esporta
              </Button>
            )}
            {extraActions}
          </>
        }
      />
      {!canExport && <p className="sr-only">Il tuo ruolo non può esportare</p>}
      {filters}
      {bulkActions}
      {children}
    </div>
  )
}
