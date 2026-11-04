import type { Block, BlockType } from '@/features/email/blocks'

export const BLOCK_LABEL: Record<BlockType, string> = {
  heading: 'Titolo',
  text: 'Testo',
  image: 'Immagine',
  button: 'Pulsante',
  columns: 'Due colonne',
  divider: 'Separatore',
  spacer: 'Spazio',
  social: 'Social',
  logo: 'Logo',
  footer: 'Piè di pagina',
}

/** Blocks that can be added from "Aggiungi blocco", in the order of the menu (the footer is always there). */
export const ADDABLE: BlockType[] = ['heading', 'text', 'image', 'button', 'columns', 'divider', 'spacer', 'social', 'logo']

const newId = () => `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
const plainText = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

export function newBlock(type: BlockType): Block {
  const id = newId()
  switch (type) {
    case 'heading':
      return { id, type, text: 'Un titolo', align: 'left' }
    case 'text':
      return { id, type, html: '<p>Scrivi qui il testo.</p>', align: 'left' }
    case 'image':
      return { id, type, url: '', alt: '', width: 'full' }
    case 'button':
      return { id, type, label: 'Scopri di più', href: '{{sito}}', align: 'left' }
    case 'columns':
      return {
        id,
        type,
        left: [{ id: newId(), type: 'text', html: '<p>Colonna di sinistra</p>', align: 'left' }],
        right: [{ id: newId(), type: 'text', html: '<p>Colonna di destra</p>', align: 'left' }],
      }
    case 'spacer':
      return { id, type, size: 'm' }
    case 'social':
      return { id, type }
    default:
      return { id, type } as Block
  }
}

/** What a block says, in a few words: "Titolo Le offerte della settimana". */
export function blockSummary(b: Block): string {
  const label = BLOCK_LABEL[b.type]
  const detail =
    b.type === 'heading'
      ? b.text
      : b.type === 'text'
        ? plainText(b.html)
        : b.type === 'button'
          ? b.label
          : b.type === 'image'
            ? b.alt || (b.url ? '' : 'da caricare')
            : ''
  const short = detail.length > 60 ? detail.slice(0, 57) + '…' : detail
  return short ? `${label} ${short}` : label
}

/** Blocks that the preview can draw now (an image still to upload is left out). */
export function previewable(blocks: Block[]): Block[] {
  return blocks.filter(b => b.type !== 'image' || b.url)
}
