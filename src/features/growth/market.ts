// Studio di mercato (tappa 17, choice 1A): how many businesses of a sector there are in an Italian area, and how many
// have a site, only a social page or nothing. From OpenStreetMap (Overpass). Pure parts, easy to test: the query, the
// counts and the sample of the sites for the quick analysis. Only numbers are kept: the elements are read in memory
// and dropped.

import type { MarketAreaLevel, MarketCounts } from '@/db/schema'

export type Sector = { label: string; filters: string[]; /** Word used in the weekly posts ("i B&B di Vasto"). */ plural: string }

/** The same sectors as the tool of the site (Sito-web, strumenti/prospezione/lib.mjs). */
export const SECTORS: Record<string, Sector> = {
  bnb: { label: 'B&B e case vacanza', plural: 'B&B e case vacanza', filters: ['["tourism"="guest_house"]', '["tourism"="apartment"]'] },
  hotel: { label: 'Hotel', plural: 'hotel', filters: ['["tourism"="hotel"]'] },
  agriturismo: { label: 'Agriturismi', plural: 'agriturismi', filters: ['["tourism"="chalet"]', '["agritourism"="yes"]'] },
  ristorante: { label: 'Ristoranti', plural: 'ristoranti', filters: ['["amenity"="restaurant"]'] },
  pizzeria: { label: 'Pizzerie', plural: 'pizzerie', filters: ['["amenity"~"^(restaurant|fast_food)$"]["cuisine"~"pizza"]'] },
  bar: { label: 'Bar e caffè', plural: 'bar', filters: ['["amenity"~"^(cafe|bar|pub)$"]'] },
  gelateria: { label: 'Gelaterie', plural: 'gelaterie', filters: ['["amenity"="ice_cream"]', '["shop"="ice_cream"]'] },
  lido: { label: 'Lidi e stabilimenti', plural: 'lidi', filters: ['["leisure"="beach_resort"]'] },
  parrucchiere: { label: 'Parrucchieri', plural: 'parrucchieri', filters: ['["shop"="hairdresser"]'] },
  estetista: { label: 'Centri estetici', plural: 'centri estetici', filters: ['["shop"="beauty"]'] },
  palestra: { label: 'Palestre e studi fitness', plural: 'palestre', filters: ['["leisure"="fitness_centre"]'] },
  fisioterapista: { label: 'Fisioterapisti', plural: 'fisioterapisti', filters: ['["healthcare"="physiotherapist"]'] },
  dentista: { label: 'Dentisti', plural: 'dentisti', filters: ['["amenity"="dentist"]', '["healthcare"="dentist"]'] },
  nutrizionista: { label: 'Nutrizionisti e dietisti', plural: 'nutrizionisti', filters: ['["healthcare:speciality"~"nutrition|dietetics"]'] },
  artigiano: { label: 'Artigiani', plural: 'artigiani', filters: ['["craft"]'] },
  negozio: { label: 'Negozi', plural: 'negozi', filters: ['["shop"]["shop"!~"^(supermarket|convenience|vacant|kiosk)$"]["brand"!~"."]'] },
  cantina: { label: 'Cantine', plural: 'cantine', filters: ['["craft"="winery"]', '["shop"="wine"]'] },
}

export const AREA_LEVELS: Record<MarketAreaLevel, { label: string; adminLevel: number }> = {
  comune: { label: 'Comune', adminLevel: 8 },
  provincia: { label: 'Provincia', adminLevel: 6 },
  regione: { label: 'Regione', adminLevel: 4 },
}

/** `chiave=valore` of OpenStreetMap, as written by the user for a sector not in the list. */
export const OSM_TAG = /^([a-z_:]{2,40})=([A-Za-z0-9_:;-]{1,40})$/

const quoted = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')

export function sectorLabel(sector: string, osmTag: string | null): string {
  return sector === 'tag' ? `Filtro ${osmTag ?? ''}` : (SECTORS[sector]?.label ?? sector)
}

export function sectorPlural(sector: string): string {
  return sector === 'tag' ? 'attività' : (SECTORS[sector]?.plural ?? 'attività')
}

/** The Overpass query: elements with a name in the administrative area, with their tags only. */
export function overpassQuery(q: { sector: string; osmTag?: string | null; area: string; level: MarketAreaLevel }, timeout = 90): string {
  let filters: string[]
  if (q.sector === 'tag') {
    const m = OSM_TAG.exec(q.osmTag ?? '')
    if (!m) throw new Error('Filtro non valido: scrivi chiave=valore, per esempio shop=bakery')
    filters = [`["${m[1]}"="${m[2]}"]`]
  } else {
    const s = SECTORS[q.sector]
    if (!s) throw new Error('Settore sconosciuto')
    filters = s.filters
  }
  const area = q.area.trim()
  if (area.length < 2 || area.length > 80) throw new Error('Zona non valida')
  const lines = filters.map(f => `  nwr${f}["name"](area.zona);`).join('\n')
  return `[out:json][timeout:${timeout}];
area["boundary"="administrative"]["admin_level"="${AREA_LEVELS[q.level].adminLevel}"]["name"="${quoted(area)}"]->.zona;
(
${lines}
);
out tags;`
}

export type OsmElement = { type: string; id: number; tags?: Record<string, string> }

const SOCIAL = /(^|\.)(facebook\.com|fb\.com|instagram\.com|tiktok\.com|linktr\.ee)$/i

function host(raw: string): string | null {
  try {
    return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname
  } catch {
    return null
  }
}

/** The website of an element, or null; a Facebook or Instagram page given as website counts as social. */
export function websiteOf(tags: Record<string, string>): string | null {
  const raw = (tags.website || tags['contact:website'] || tags.url || '').split(';')[0].trim()
  if (!raw) return null
  const h = host(raw)
  if (!h || SOCIAL.test(h)) return null
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
}

function hasSocial(tags: Record<string, string>): boolean {
  if (tags['contact:facebook'] || tags.facebook || tags['contact:instagram'] || tags.instagram || tags['contact:tiktok']) return true
  const raw = (tags.website || tags['contact:website'] || tags.url || '').split(';')[0].trim()
  const h = raw ? host(raw) : null
  return !!h && SOCIAL.test(h)
}

/** The same place drawn twice (node and area) is counted once: same name and same website or phone. */
function dedupe(elements: OsmElement[]): OsmElement[] {
  const seen = new Set<string>()
  const out: OsmElement[] = []
  for (const e of elements) {
    const t = e.tags ?? {}
    const name = (t.name ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
    if (!name) continue
    const key = `${name}|${(websiteOf(t) ?? '').toLowerCase()}|${(t.phone || t['contact:phone'] || '').replace(/\D/g, '')}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(e)
  }
  return out
}

export function countElements(elements: OsmElement[]): MarketCounts {
  const list = dedupe(elements)
  let withSite = 0
  let socialOnly = 0
  for (const e of list) {
    const t = e.tags ?? {}
    if (websiteOf(t)) withSite++
    else if (hasSocial(t)) socialOnly++
  }
  return { total: list.length, withSite, socialOnly, nothing: list.length - withSite - socialOnly }
}

/** Up to `n` different websites, taken at random (the random function is given for the tests). */
export function sampleSites(elements: OsmElement[], n = 15, random: () => number = Math.random): string[] {
  const sites = [
    ...new Set(
      dedupe(elements)
        .map(e => websiteOf(e.tags ?? {}))
        .filter((s): s is string => !!s),
    ),
  ]
  for (let i = sites.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[sites[i], sites[j]] = [sites[j], sites[i]]
  }
  return sites.slice(0, n)
}

/** Shares rounded to whole percent; null when there is nothing to divide. */
export const pct = (part: number, whole: number): number | null => (whole > 0 ? Math.round((part / whole) * 100) : null)

/** One line for people: "Su 84 ristoranti a Vasto, 31 non hanno un sito (37%)". */
export function headline(c: MarketCounts, plural: string, area: string): string {
  if (c.total === 0) return `Nessun dato su OpenStreetMap per ${plural} a ${area}`
  const without = c.socialOnly + c.nothing
  return `Su ${c.total} ${plural} a ${area}, ${without} non hanno un sito (${pct(without, c.total)}%)`
}
