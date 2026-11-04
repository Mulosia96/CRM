'use client'

import { useEffect, useRef } from 'react'
import { Bold, Italic, Link2 } from 'lucide-react'
import { Button } from '@/components/ui/button'

/**
 * Text with a small toolbar (bold, italic, link). The HTML is cleaned on the server when the email is saved
 * (sanitizeTextHtml), so only paragraphs, bold, italic and safe links survive whatever is pasted here.
 */
export function RichText({
  id,
  html,
  label,
  onChange,
  registerInsert,
}: {
  id: string
  html: string
  label: string
  onChange: (html: string) => void
  /** Lets "Inserisci campo" write into this text, where the cursor was. */
  registerInsert?: (insert: (token: string) => void) => void
}) {
  const ref = useRef<HTMLDivElement>(null)

  // The content is set when another block is chosen, not at every key: the cursor stays where it is.
  useEffect(() => {
    if (ref.current) ref.current.innerHTML = html
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the block changes
  }, [id])

  useEffect(() => {
    registerInsert?.(token => {
      const el = ref.current
      if (!el) return
      el.focus()
      document.execCommand('insertText', false, ` ${token}`)
      onChange(el.innerHTML)
    })
  }, [registerInsert, onChange])

  const run = (command: string, value?: string) => {
    ref.current?.focus()
    document.execCommand(command, false, value)
    if (ref.current) onChange(ref.current.innerHTML)
  }

  return (
    <div className="rounded-lg border border-input bg-card focus-within:ring-2 focus-within:ring-ring">
      <div role="toolbar" aria-label={`Formato di: ${label}`} className="flex gap-1 border-b p-1">
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Grassetto" onMouseDown={e => e.preventDefault()} onClick={() => run('bold')}>
          <Bold aria-hidden />
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Corsivo" onMouseDown={e => e.preventDefault()} onClick={() => run('italic')}>
          <Italic aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Collegamento"
          onMouseDown={e => e.preventDefault()}
          onClick={() => {
            const url = window.prompt('Indirizzo del collegamento (inizia con https://)')
            if (url && /^https:\/\/\S+$/.test(url.trim())) run('createLink', url.trim())
          }}
        >
          <Link2 aria-hidden />
        </Button>
      </div>
      <div
        ref={ref}
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        contentEditable
        suppressContentEditableWarning
        className="min-h-28 px-3 py-2 text-sm outline-none [&_a]:text-primary [&_a]:underline [&_p]:mb-2"
        onInput={e => onChange((e.target as HTMLDivElement).innerHTML)}
      />
    </div>
  )
}
