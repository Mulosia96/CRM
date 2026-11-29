'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createDashboard } from '@/features/reports/dashboard-actions'

/** "Nuova dashboard": a name, then the empty page where the tiles are added. */
export function NewDashboardButton({ variant = 'outline', defaultOpen = false }: { variant?: 'outline' | 'default'; defaultOpen?: boolean }) {
  const router = useRouter()
  const [open, setOpen] = useState(defaultOpen)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <>
      <Button type="button" variant={variant} onClick={() => setOpen(true)}>
        Nuova dashboard
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Nuova dashboard</DialogTitle>
            <DialogDescription>Dalle un nome: poi aggiungi i riquadri con i report.</DialogDescription>
          </DialogHeader>
          <form
            id="new-dashboard"
            className="space-y-1"
            onSubmit={e => {
              e.preventDefault()
              startTransition(async () => {
                const r = await createDashboard(name)
                if (!r.ok) return setError(r.error)
                router.push(`/report/dashboard/${r.data.id}`)
              })
            }}
          >
            <Label htmlFor="new-dashboard-name">Nome</Label>
            <Input id="new-dashboard-name" value={name} onChange={e => setName(e.target.value)} maxLength={120} required />
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </form>
          <DialogFooter>
            <Button type="submit" form="new-dashboard" disabled={pending}>
              Crea
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
