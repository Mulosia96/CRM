// The chart of a report as a PNG (plan tappa 6, Task 12): title, period, the chart and its legend,
// always in the light theme because images usually end up in documents and slides.

const STYLE_PROPS = [
  'fill',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'opacity',
  'font-size',
  'font-family',
  'font-weight',
  'text-anchor',
  'dominant-baseline',
]

/** Copies the computed look of every element into its attributes, so the SVG draws the same outside the page. */
function inlineStyles(svg: SVGSVGElement) {
  for (const el of [svg, ...svg.querySelectorAll<SVGElement>('*')]) {
    const cs = getComputedStyle(el)
    el.setAttribute('style', STYLE_PROPS.map(p => `${p}:${cs.getPropertyValue(p)}`).join(';'))
    el.removeAttribute('class')
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = url
  })
}

export async function downloadChartImage(figure: HTMLElement, title: string, subtitle: string, filename: string): Promise<void> {
  const original = figure.querySelector<SVGSVGElement>('svg')
  if (!original) return
  const box = original.getBoundingClientRect()

  // A light copy outside the screen: the colours come from the light tokens.
  const stage = document.createElement('div')
  stage.className = 'force-light'
  stage.style.cssText = `position:fixed;left:-10000px;top:0;width:${Math.ceil(figure.getBoundingClientRect().width)}px`
  const copy = figure.cloneNode(true) as HTMLElement
  stage.appendChild(copy)
  document.body.appendChild(stage)
  try {
    const svg = copy.querySelector<SVGSVGElement>('svg')!
    inlineStyles(svg)
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    svg.setAttribute('width', String(box.width))
    svg.setAttribute('height', String(box.height))
    const look = getComputedStyle(stage)
    const color = (name: string) => look.getPropertyValue(name).trim()
    const font = getComputedStyle(document.body).fontFamily
    // The legend: every item with a colour swatch (legends of bars, lines, slices and the map).
    const legend = [...copy.querySelectorAll('li')]
      .map(li => ({
        swatch: li.querySelector('span[aria-hidden]'),
        text: [...li.childNodes]
          .map(n => (n.textContent ?? '').replace(/\s+/g, ' ').trim())
          .filter(Boolean)
          .join('  '),
      }))
      .filter(x => x.swatch && x.text)
      .map(x => ({ fill: getComputedStyle(x.swatch!).backgroundColor, text: x.text }))

    const pad = 24
    const legendH = legend.length * 20
    const width = Math.max(box.width, 320) + pad * 2
    const height = pad + 28 + 22 + 12 + box.height + (legendH ? 12 + legendH : 0) + pad
    const scale = 2
    const canvas = document.createElement('canvas')
    canvas.width = width * scale
    canvas.height = height * scale
    const ctx = canvas.getContext('2d')!
    ctx.scale(scale, scale)
    ctx.fillStyle = color('--card') || '#ffffff'
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = color('--foreground') || '#1d1a33'
    ctx.font = `600 18px ${font}`
    ctx.fillText(title, pad, pad + 18)
    ctx.fillStyle = color('--muted-foreground') || '#625d80'
    ctx.font = `13px ${font}`
    ctx.fillText(subtitle, pad, pad + 28 + 14)

    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }))
    try {
      const img = await loadImage(url)
      ctx.drawImage(img, pad, pad + 28 + 22 + 12, box.width, box.height)
    } finally {
      URL.revokeObjectURL(url)
    }

    let y = pad + 28 + 22 + 12 + box.height + 12
    ctx.font = `12px ${font}`
    for (const item of legend) {
      ctx.fillStyle = item.fill
      ctx.fillRect(pad, y + 3, 10, 10)
      ctx.fillStyle = color('--foreground') || '#1d1a33'
      ctx.fillText(item.text, pad + 16, y + 12)
      y += 20
    }

    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
    if (!blob) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = filename
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  } finally {
    stage.remove()
  }
}

/** A file name from the title: "Vendite per mese" → "vendite-per-mese.png". */
export const imageName = (title: string) =>
  `${
    title
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'grafico'
  }.png`
