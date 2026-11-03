import type { EmailContent } from './blocks'
import { COPY, KIND_LABEL, OCCASION_LABEL, type Occasion, type TemplateKind } from './templates-copy'

export type { Occasion, TemplateKind }
export const TEMPLATE_KINDS: TemplateKind[] = ['negozio', 'ristorazione', 'studio', 'b2b']
export const OCCASIONS: Occasion[] = ['benvenuto', 'promozione', 'newsletter', 'evento', 'auguri', 'premio']

export type ReadyTemplate = { key: string; kind: TemplateKind; occasion: Occasion; name: string; content: EmailContent }

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function build(kind: TemplateKind, occasion: Occasion): ReadyTemplate {
  const c = COPY[kind][occasion]
  return {
    key: `${kind}-${occasion}`,
    kind,
    occasion,
    name: `${OCCASION_LABEL[occasion]} · ${KIND_LABEL[kind]}`,
    content: {
      subject: c.subject,
      blocks: [
        { id: 'logo', type: 'logo' },
        { id: 'heading', type: 'heading', text: c.heading, align: 'left' },
        { id: 'text', type: 'text', html: c.paragraphs.map(p => `<p>${esc(p)}</p>`).join(''), align: 'left' },
        { id: 'button', type: 'button', label: c.button, href: '{{sito}}', align: 'left' },
        { id: 'footer', type: 'footer' },
      ],
    },
  }
}

/** The 24 ready-made templates: 6 occasions for each of the 4 kinds of business (design 2026-11-02 §5.1). */
export const READY_TEMPLATES: ReadyTemplate[] = TEMPLATE_KINDS.flatMap(kind => OCCASIONS.map(occasion => build(kind, occasion)))

const FOOD = /pizz|ristor|tratt|osteria|bar\b|^bar|caff|pub|panin|gelat|pastic|forno|panett|enotec|birr|sushi|bistrot|food|cucina/i
const STUDIO =
  /studio|avvoc|commerc|notai|dentist|medic|fisio|psicol|veterin|estetic|parrucch|barbier|benessere|palestra|yoga|consulen|architet|geometr|ingegn/i

/** Which family of templates fits a business, from what it told at the start (onboarding). */
export function templateKindFor(businessType: string | null, sellsTo: 'people' | 'companies' | 'both' | null): TemplateKind {
  const type = businessType ?? ''
  if (FOOD.test(type)) return 'ristorazione'
  if (STUDIO.test(type)) return 'studio'
  if (sellsTo === 'companies') return 'b2b'
  return 'negozio'
}

/** All ready-made templates, the ones of the business's family first. */
export function templatesFor(businessType: string | null, sellsTo: 'people' | 'companies' | 'both' | null): ReadyTemplate[] {
  const mine = templateKindFor(businessType, sellsTo)
  return [...READY_TEMPLATES.filter(t => t.kind === mine), ...READY_TEMPLATES.filter(t => t.kind !== mine)]
}
