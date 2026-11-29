// Italian provinces and regions (ISTAT, 2026): the region of a person comes from their province (design 2026-11-02 §7.1).
// Sigla, name, region. The four Sardinian provinces of 2025 (Gallura Nord-Est Sardegna, Medio Campidano...) are
// written with the codes most people still use; names not recognised go to "Senza provincia".

export const REGIONS = [
  'Abruzzo',
  'Basilicata',
  'Calabria',
  'Campania',
  'Emilia-Romagna',
  'Friuli-Venezia Giulia',
  'Lazio',
  'Liguria',
  'Lombardia',
  'Marche',
  'Molise',
  'Piemonte',
  'Puglia',
  'Sardegna',
  'Sicilia',
  'Toscana',
  'Trentino-Alto Adige',
  'Umbria',
  "Valle d'Aosta",
  'Veneto',
] as const
export type Region = (typeof REGIONS)[number]

export const PROVINCES: [string, string, Region][] = [
  ['AG', 'Agrigento', 'Sicilia'],
  ['AL', 'Alessandria', 'Piemonte'],
  ['AN', 'Ancona', 'Marche'],
  ['AO', 'Aosta', "Valle d'Aosta"],
  ['AP', 'Ascoli Piceno', 'Marche'],
  ['AQ', "L'Aquila", 'Abruzzo'],
  ['AR', 'Arezzo', 'Toscana'],
  ['AT', 'Asti', 'Piemonte'],
  ['AV', 'Avellino', 'Campania'],
  ['BA', 'Bari', 'Puglia'],
  ['BG', 'Bergamo', 'Lombardia'],
  ['BI', 'Biella', 'Piemonte'],
  ['BL', 'Belluno', 'Veneto'],
  ['BN', 'Benevento', 'Campania'],
  ['BO', 'Bologna', 'Emilia-Romagna'],
  ['BR', 'Brindisi', 'Puglia'],
  ['BS', 'Brescia', 'Lombardia'],
  ['BT', 'Barletta-Andria-Trani', 'Puglia'],
  ['BZ', 'Bolzano', 'Trentino-Alto Adige'],
  ['CA', 'Cagliari', 'Sardegna'],
  ['CB', 'Campobasso', 'Molise'],
  ['CE', 'Caserta', 'Campania'],
  ['CH', 'Chieti', 'Abruzzo'],
  ['CL', 'Caltanissetta', 'Sicilia'],
  ['CN', 'Cuneo', 'Piemonte'],
  ['CO', 'Como', 'Lombardia'],
  ['CR', 'Cremona', 'Lombardia'],
  ['CS', 'Cosenza', 'Calabria'],
  ['CT', 'Catania', 'Sicilia'],
  ['CZ', 'Catanzaro', 'Calabria'],
  ['EN', 'Enna', 'Sicilia'],
  ['FC', 'Forlì-Cesena', 'Emilia-Romagna'],
  ['FE', 'Ferrara', 'Emilia-Romagna'],
  ['FG', 'Foggia', 'Puglia'],
  ['FI', 'Firenze', 'Toscana'],
  ['FM', 'Fermo', 'Marche'],
  ['FR', 'Frosinone', 'Lazio'],
  ['GE', 'Genova', 'Liguria'],
  ['GO', 'Gorizia', 'Friuli-Venezia Giulia'],
  ['GR', 'Grosseto', 'Toscana'],
  ['IM', 'Imperia', 'Liguria'],
  ['IS', 'Isernia', 'Molise'],
  ['KR', 'Crotone', 'Calabria'],
  ['LC', 'Lecco', 'Lombardia'],
  ['LE', 'Lecce', 'Puglia'],
  ['LI', 'Livorno', 'Toscana'],
  ['LO', 'Lodi', 'Lombardia'],
  ['LT', 'Latina', 'Lazio'],
  ['LU', 'Lucca', 'Toscana'],
  ['MB', 'Monza e della Brianza', 'Lombardia'],
  ['MC', 'Macerata', 'Marche'],
  ['ME', 'Messina', 'Sicilia'],
  ['MI', 'Milano', 'Lombardia'],
  ['MN', 'Mantova', 'Lombardia'],
  ['MO', 'Modena', 'Emilia-Romagna'],
  ['MS', 'Massa-Carrara', 'Toscana'],
  ['MT', 'Matera', 'Basilicata'],
  ['NA', 'Napoli', 'Campania'],
  ['NO', 'Novara', 'Piemonte'],
  ['NU', 'Nuoro', 'Sardegna'],
  ['OR', 'Oristano', 'Sardegna'],
  ['PA', 'Palermo', 'Sicilia'],
  ['PC', 'Piacenza', 'Emilia-Romagna'],
  ['PD', 'Padova', 'Veneto'],
  ['PE', 'Pescara', 'Abruzzo'],
  ['PG', 'Perugia', 'Umbria'],
  ['PI', 'Pisa', 'Toscana'],
  ['PN', 'Pordenone', 'Friuli-Venezia Giulia'],
  ['PO', 'Prato', 'Toscana'],
  ['PR', 'Parma', 'Emilia-Romagna'],
  ['PT', 'Pistoia', 'Toscana'],
  ['PU', 'Pesaro e Urbino', 'Marche'],
  ['PV', 'Pavia', 'Lombardia'],
  ['PZ', 'Potenza', 'Basilicata'],
  ['RA', 'Ravenna', 'Emilia-Romagna'],
  ['RC', 'Reggio Calabria', 'Calabria'],
  ['RE', 'Reggio Emilia', 'Emilia-Romagna'],
  ['RG', 'Ragusa', 'Sicilia'],
  ['RI', 'Rieti', 'Lazio'],
  ['RM', 'Roma', 'Lazio'],
  ['RN', 'Rimini', 'Emilia-Romagna'],
  ['RO', 'Rovigo', 'Veneto'],
  ['SA', 'Salerno', 'Campania'],
  ['SI', 'Siena', 'Toscana'],
  ['SO', 'Sondrio', 'Lombardia'],
  ['SP', 'La Spezia', 'Liguria'],
  ['SR', 'Siracusa', 'Sicilia'],
  ['SS', 'Sassari', 'Sardegna'],
  ['SU', 'Sud Sardegna', 'Sardegna'],
  ['SV', 'Savona', 'Liguria'],
  ['TA', 'Taranto', 'Puglia'],
  ['TE', 'Teramo', 'Abruzzo'],
  ['TN', 'Trento', 'Trentino-Alto Adige'],
  ['TO', 'Torino', 'Piemonte'],
  ['TP', 'Trapani', 'Sicilia'],
  ['TR', 'Terni', 'Umbria'],
  ['TS', 'Trieste', 'Friuli-Venezia Giulia'],
  ['TV', 'Treviso', 'Veneto'],
  ['UD', 'Udine', 'Friuli-Venezia Giulia'],
  ['VA', 'Varese', 'Lombardia'],
  ['VB', 'Verbano-Cusio-Ossola', 'Piemonte'],
  ['VC', 'Vercelli', 'Piemonte'],
  ['VE', 'Venezia', 'Veneto'],
  ['VI', 'Vicenza', 'Veneto'],
  ['VR', 'Verona', 'Veneto'],
  ['VT', 'Viterbo', 'Lazio'],
  ['VV', 'Vibo Valentia', 'Calabria'],
]

/** Other ways people write a province (old names, short names). */
const ALIASES: Record<string, string> = {
  monza: 'MB',
  'monza brianza': 'MB',
  brianza: 'MB',
  pesaro: 'PU',
  urbino: 'PU',
  massa: 'MS',
  carrara: 'MS',
  forli: 'FC',
  cesena: 'FC',
  'reggio di calabria': 'RC',
  'reggio nell emilia': 'RE',
  'reggio emilia romagna': 'RE',
  bozen: 'BZ',
  'alto adige': 'BZ',
  'sud tirolo': 'BZ',
  aquila: 'AQ',
  spezia: 'SP',
  barletta: 'BT',
  andria: 'BT',
  trani: 'BT',
  verbania: 'VB',
  'carbonia iglesias': 'SU',
  'medio campidano': 'SU',
  'olbia tempio': 'SS',
  ogliastra: 'NU',
}

/** Lower case, no accents, no punctuation: "Forlì-Cesena" → "forli cesena". */
export function plain(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .trim()
}

const BY_KEY = new Map<string, string>()
for (const [code, name] of PROVINCES) {
  BY_KEY.set(code.toLowerCase(), code)
  BY_KEY.set(plain(name), code)
}
for (const [k, v] of Object.entries(ALIASES)) BY_KEY.set(k, v)

const REGION_OF = new Map(PROVINCES.map(([code, , region]) => [code, region]))
const NAME_OF = new Map(PROVINCES.map(([code, name]) => [code, name]))

/** The code of a province however it is written ("mi", "Milano", "MILANO"), or null. */
export function provinceCode(input: string | null | undefined): string | null {
  if (!input) return null
  return BY_KEY.get(plain(input)) ?? null
}

export const provinceName = (code: string) => NAME_OF.get(code) ?? code
export const regionOf = (code: string): Region | null => REGION_OF.get(code) ?? null
