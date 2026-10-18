import Link from 'next/link'
import { Download, Plus, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'

type Props = {
  title: string
  description?: string
  newHref?: string
  importHref?: string
  /** Export control. When omitted a disabled button is shown, so the action is always where people expect it. */
  exportControl?: React.ReactNode
  canExport: boolean
  filters?: React.ReactNode
  bulkActions?: React.ReactNode
  children: React.ReactNode
}

/**
 * Every list page has the same header: title, then "Nuovo", "Importa" and "Esporta"
 * always visible (design §8). On narrow screens they stay visible as compact buttons.
 */
export function ListPage({ title, description, newHref, importHref, exportControl, canExport, filters, bulkActions, children }: Props) {
  return (
    <div className="space-y-4 p-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">{title}</h1>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        <div className="flex items-center gap-2">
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
            <Button
              size="sm"
              variant="outline"
              disabled
              title={canExport ? 'Esportazione non disponibile qui' : 'Solo il titolare può esportare'}
            >
              <Download aria-hidden />
              Esporta
            </Button>
          )}
        </div>
      </header>
      {!canExport && <p className="sr-only">Solo il titolare può esportare</p>}
      {filters}
      {bulkActions}
      {children}
    </div>
  )
}
