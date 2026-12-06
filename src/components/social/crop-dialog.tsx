'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { CROP_RATIOS, cropBox, type CropRatio } from '@/features/social/channels'
import { cn } from '@/lib/utils'

// "Ritaglia" (tappa 16, Task 1): the biggest centred part of the photo in the shape chosen, done in the browser.
// Nothing leaves the computer until the person saves.

const LABEL: Record<CropRatio, string> = { '1:1': 'Quadrata 1:1', '4:5': 'Verticale 4:5', '16:9': 'Orizzontale 16:9', '9:16': 'Storia 9:16' }

export function CropDialog({
  source,
  suggested,
  onCancel,
  onDone,
}: {
  source: { url: string; name: string; type: string }
  suggested: CropRatio
  onCancel: () => void
  onDone: (file: File) => void
}) {
  const [ratio, setRatio] = useState<CropRatio>(suggested)
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let gone = false
    fetch(source.url)
      .then(r => r.blob())
      .then(b => createImageBitmap(b))
      .then(b => (gone ? b.close() : setBitmap(b)))
      .catch(() => setError('La foto non si apre per il ritaglio. Riprova.'))
    return () => {
      gone = true
    }
  }, [source.url])

  const box = bitmap ? cropBox(bitmap.width, bitmap.height, ratio) : null

  async function apply() {
    if (!bitmap || !box) return
    const canvas = document.createElement('canvas')
    canvas.width = box.width
    canvas.height = box.height
    canvas.getContext('2d')!.drawImage(bitmap, box.x, box.y, box.width, box.height, 0, 0, box.width, box.height)
    const type = source.type === 'image/png' ? 'image/png' : 'image/jpeg'
    const blob = await new Promise<Blob | null>(ok => canvas.toBlob(ok, type, 0.92))
    if (!blob) return setError('Il ritaglio non è riuscito. Riprova.')
    const name = source.name.replace(/\.[a-z0-9]+$/i, '') + (type === 'image/png' ? '.png' : '.jpg')
    onDone(new File([blob], name, { type }))
  }

  return (
    <Dialog open onOpenChange={o => !o && onCancel()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Ritaglia la foto</DialogTitle>
          <DialogDescription>Scegli la forma: il CRM tiene la parte centrale più grande possibile.</DialogDescription>
        </DialogHeader>
        <div role="radiogroup" aria-label="Forma" className="flex flex-wrap gap-1">
          {(Object.keys(CROP_RATIOS) as CropRatio[]).map(r => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={ratio === r}
              onClick={() => setRatio(r)}
              className={cn('rounded-md border px-2 py-1 text-sm', ratio === r ? 'border-primary bg-primary/10 font-medium' : 'bg-card')}
            >
              {LABEL[r]}
            </button>
          ))}
        </div>
        <div className="flex justify-center overflow-hidden rounded-lg bg-muted">
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
            <img src={source.url} alt="" className="block max-h-80 max-w-full" />
            {bitmap && box && (
              <div
                aria-hidden
                className="pointer-events-none absolute border-2 border-primary shadow-[0_0_0_9999px_rgb(0_0_0/0.45)]"
                style={{
                  left: `${(box.x / bitmap.width) * 100}%`,
                  top: `${(box.y / bitmap.height) * 100}%`,
                  width: `${(box.width / bitmap.width) * 100}%`,
                  height: `${(box.height / bitmap.height) * 100}%`,
                }}
              />
            )}
          </div>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>
            Annulla
          </Button>
          <Button onClick={() => void apply()} disabled={!bitmap}>
            Ritaglia
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
