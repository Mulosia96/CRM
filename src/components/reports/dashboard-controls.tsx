'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { addTile, deleteDashboard, setDashboardPeriod, shareDashboard } from '@/features/reports/dashboard-actions'
import { PERIOD_LABEL, PERIOD_PRESETS, type PeriodPreset } from '@/features/reports/spec'

const selectClass = 'h-9 w-full rounded-lg border border-input bg-card px-2 text-sm'
const SIZES = [
  { width: 3, label: 'Piccolo (un quarto)' },
  { width: 6, label: 'Medio (metà)' },
  { width: 9, label: 'Grande (tre quarti)' },
  { width: 12, label: 'Intero' },
]

/** The period of the whole page: everyone can change it for themselves (in the address); editors also save it. */
export function DashboardPeriod({ dashboardId, period, canEdit }: { dashboardId: string; period: PeriodPreset; canEdit: boolean }) {
  const router = useRouter()
  const pathname = usePathname()
  const [, startTransition] = useTransition()
  return (
    <div className="flex items-center gap-2">
      <Label htmlFor="dashboard-period" className="shrink-0">
        Periodo
      </Label>
      <select
        id="dashboard-period"
        className={selectClass}
        value={period}
        onChange={e => {
          const p = e.target.value
          startTransition(async () => {
            if (canEdit) await setDashboardPeriod(dashboardId, p)
            router.replace(`${pathname}?periodo=${p}`, { scroll: false })
          })
        }}
      >
        {PERIOD_PRESETS.map(p => (
          <option key={p} value={p}>
            {PERIOD_LABEL[p]}
          </option>
        ))}
      </select>
    </div>
  )
}

/** "Aggiungi un riquadro": a saved report, or a new one made on the spot. */
export function AddTileButton({ dashboardId, reports, full }: { dashboardId: string; reports: { id: string; name: string }[]; full: boolean }) {
  const [open, setOpen] = useState(false)
  const [reportId, setReportId] = useState(reports[0]?.id ?? '')
  const [width, setWidth] = useState(6)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)} disabled={full} title={full ? 'Questa dashboard ha già tutti i riquadri possibili' : undefined}>
        Aggiungi un riquadro
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Aggiungi un riquadro</DialogTitle>
            <DialogDescription>Scegli un report salvato, oppure creane uno nuovo che finisce qui.</DialogDescription>
          </DialogHeader>
          {reports.length > 0 ? (
            <form
              id="add-tile"
              className="grid gap-3"
              onSubmit={e => {
                e.preventDefault()
                startTransition(async () => {
                  const r = await addTile(dashboardId, reportId, width, 2)
                  if (!r.ok) return setError(r.error)
                  setError(null)
                  setOpen(false)
                })
              }}
            >
              <div className="space-y-1">
                <Label htmlFor="add-tile-report">Report</Label>
                <select id="add-tile-report" className={selectClass} value={reportId} onChange={e => setReportId(e.target.value)}>
                  {reports.map(r => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="add-tile-size">Larghezza</Label>
                <select id="add-tile-size" className={selectClass} value={width} onChange={e => setWidth(Number(e.target.value))}>
                  {SIZES.map(s => (
                    <option key={s.width} value={s.width}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">Non ci sono ancora report salvati che puoi vedere.</p>
          )}
          <DialogFooter>
            <Button variant="outline" nativeButton={false} render={<Link href={`/report/nuovo?dashboard=${dashboardId}`} />}>
              Crea un report nuovo
            </Button>
            {reports.length > 0 && (
              <Button type="submit" form="add-tile" disabled={pending || !reportId}>
                Aggiungi
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** "Chi la vede": the roles that may see reports; the owner always does, and the reports on it follow. */
export function ShareButton({
  dashboardId,
  roles,
  visibleTo,
}: {
  dashboardId: string
  roles: { id: string; name: string; owner: boolean }[]
  visibleTo: string[]
}) {
  const [open, setOpen] = useState(false)
  const [chosen, setChosen] = useState(visibleTo)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const others = roles.filter(r => !r.owner)
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        Chi la vede
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Chi vede questa dashboard</DialogTitle>
            <DialogDescription>
              Il titolare e chi l’ha creata la vedono sempre. Compaiono solo i ruoli che possono vedere i report; anche i report dei riquadri diventano visibili
              a questi ruoli.
            </DialogDescription>
          </DialogHeader>
          <form
            id="share-dashboard"
            onSubmit={e => {
              e.preventDefault()
              startTransition(async () => {
                const r = await shareDashboard(dashboardId, chosen)
                if (!r.ok) return setError(r.error)
                setError(null)
                setOpen(false)
              })
            }}
          >
            <fieldset className="space-y-1.5">
              <legend className="sr-only">Ruoli</legend>
              {others.length === 0 && <p className="text-sm text-muted-foreground">Nessun altro ruolo può vedere i report.</p>}
              {others.map(r => (
                <label key={r.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={chosen.includes(r.id)}
                    onChange={e => setChosen(v => (e.target.checked ? [...v, r.id] : v.filter(x => x !== r.id)))}
                  />
                  {r.name}
                </label>
              ))}
            </fieldset>
            {error && (
              <p role="alert" className="mt-2 text-sm text-destructive">
                {error}
              </p>
            )}
          </form>
          <DialogFooter>
            <Button type="submit" form="share-dashboard" disabled={pending}>
              Salva
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

export function DeleteDashboardButton({ dashboardId }: { dashboardId: string }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        className="text-destructive"
        disabled={pending}
        onClick={() => {
          if (!window.confirm('Eliminare questa dashboard? I report restano.')) return
          startTransition(async () => {
            const r = await deleteDashboard(dashboardId)
            if (r.ok) router.push('/report')
            else setError(r.error)
          })
        }}
      >
        Elimina
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  )
}
