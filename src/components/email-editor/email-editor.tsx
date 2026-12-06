'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { Block, BlockType, EmailContent } from '@/features/email/blocks'
import { ADDABLE, BLOCK_LABEL, newBlock } from './block-meta'
import { BlockList } from './block-list'
import { BlockPanel, type LinkablePage } from './block-panel'
import { EmailPreview } from './preview'
import { moveBlock } from './reorder'

/** The block editor of the emails (design 2026-11-02 §5.1): blocks on the left, options of the chosen one, live preview. */
export function EmailEditor({
  value,
  onChange,
  readOnly = false,
  pages,
}: {
  value: EmailContent
  onChange: (v: EmailContent) => void
  readOnly?: boolean
  /** The published landing pages a button or an image can link to. */
  pages?: LinkablePage[]
}) {
  const [selected, setSelected] = useState<string | null>(value.blocks.find(b => b.type === 'heading')?.id ?? value.blocks[0]?.id ?? null)
  const blocks = value.blocks
  const setBlocks = (next: Block[]) => onChange({ ...value, blocks: next })
  const current = blocks.find(b => b.id === selected) ?? null

  const add = (type: BlockType) => {
    const b = newBlock(type)
    // After the chosen block, or before the footer when nothing (or the footer) is chosen.
    const chosen = blocks.findIndex(x => x.id === selected)
    const footer = blocks.findIndex(x => x.type === 'footer')
    const at = chosen >= 0 && blocks[chosen].type !== 'footer' ? chosen + 1 : footer >= 0 ? footer : blocks.length
    const next = blocks.slice()
    next.splice(at, 0, b)
    setBlocks(next)
    setSelected(b.id)
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="space-y-4">
        <div className="space-y-3 rounded-xl border bg-card p-4">
          <div className="space-y-1">
            <Label htmlFor="email-subject">Oggetto</Label>
            <Input id="email-subject" value={value.subject} disabled={readOnly} onChange={e => onChange({ ...value, subject: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="email-preheader">Testo d’anteprima (facoltativo)</Label>
            <Input
              id="email-preheader"
              value={value.preheader ?? ''}
              disabled={readOnly}
              placeholder="La riga che si vede accanto all’oggetto"
              onChange={e => onChange({ ...value, preheader: e.target.value || undefined })}
            />
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold">Blocchi</h3>
            {!readOnly && (
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button type="button" size="sm" variant="outline" />}>
                  <Plus aria-hidden />
                  Aggiungi blocco
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuGroup>
                    {ADDABLE.map(t => (
                      <DropdownMenuItem key={t} onClick={() => add(t)}>
                        {BLOCK_LABEL[t]}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
          <BlockList
            blocks={blocks}
            selected={selected}
            readOnly={readOnly}
            onSelect={setSelected}
            onMove={(from, to) => setBlocks(moveBlock(blocks, from, to))}
            onRemove={id => {
              setBlocks(blocks.filter(b => b.id !== id))
              if (selected === id) setSelected(null)
            }}
          />
        </div>
        {current && (
          <BlockPanel key={current.id} block={current} readOnly={readOnly} pages={pages} onChange={b => setBlocks(blocks.map(x => (x.id === b.id ? b : x)))} />
        )}
      </div>
      <div className="xl:sticky xl:top-4 xl:self-start">
        <EmailPreview content={value} />
      </div>
    </div>
  )
}
