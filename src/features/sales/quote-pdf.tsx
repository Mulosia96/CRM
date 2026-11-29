import 'server-only'
import { Document, Image, Page, renderToBuffer, StyleSheet, Text, View } from '@react-pdf/renderer'
import { formatEuro } from '@/lib/money'
import type { QuoteSnapshot } from './quotes'

// The PDF of a quote (plan tappa 7, Task 5): A4, logo and data of the business, customer, lines, VAT summary,
// total, validity, conditions and page numbers. Always drawn from a snapshot, so a sent quote never changes.
// Fonts: Helvetica, built into every PDF reader (Latin letters, accents and €).

const INK = '#1d1a33'
const MUTED = '#625d80'
const LINE = '#d9d6e8'

const s = StyleSheet.create({
  page: { paddingTop: 40, paddingBottom: 56, paddingHorizontal: 40, fontFamily: 'Helvetica', fontSize: 9.5, color: INK, lineHeight: 1.35 },
  header: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 24 },
  logo: { maxWidth: 140, maxHeight: 56, objectFit: 'contain', marginBottom: 6 },
  businessName: { fontFamily: 'Helvetica-Bold', fontSize: 12 },
  muted: { color: MUTED },
  title: { fontFamily: 'Helvetica-Bold', fontSize: 18, marginBottom: 2 },
  boxes: { flexDirection: 'row', gap: 16, marginBottom: 18 },
  box: { flex: 1, borderWidth: 1, borderColor: LINE, borderRadius: 4, padding: 8 },
  label: { fontSize: 7.5, color: MUTED, textTransform: 'uppercase', marginBottom: 2 },
  bold: { fontFamily: 'Helvetica-Bold' },
  tableHead: { flexDirection: 'row', borderBottomWidth: 1, borderColor: INK, paddingBottom: 4, fontFamily: 'Helvetica-Bold', fontSize: 8.5 },
  row: { flexDirection: 'row', borderBottomWidth: 0.5, borderColor: LINE, paddingVertical: 5 },
  cDesc: { flex: 1, paddingRight: 6 },
  cQty: { width: 58, textAlign: 'right' },
  cPrice: { width: 62, textAlign: 'right' },
  cDisc: { width: 38, textAlign: 'right' },
  cVat: { width: 34, textAlign: 'right' },
  cTot: { width: 70, textAlign: 'right' },
  summary: { marginTop: 12, marginLeft: 'auto', width: 240 },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 },
  total: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderColor: INK,
    marginTop: 4,
    paddingTop: 5,
    fontFamily: 'Helvetica-Bold',
    fontSize: 12,
  },
  section: { marginTop: 18 },
  watermark: { position: 'absolute', top: 330, left: 90, fontSize: 110, color: '#e8e5f3', transform: 'rotate(-30deg)', fontFamily: 'Helvetica-Bold' },
  footer: { position: 'absolute', bottom: 24, left: 40, right: 40, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7.5, color: MUTED },
})

const day = (d: string | null) =>
  d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Rome' }) : ''
const qty = (q: string, unit: string | null) => `${q}${unit ? ` ${unit}` : ''}`

function QuoteDocument({ q }: { q: QuoteSnapshot }) {
  const b = q.business
  const draft = q.number === 'BOZZA'
  const place = [b.zip, b.city, b.province ? `(${b.province})` : null].filter(Boolean).join(' ')
  const anyDiscount = q.lines.some(l => l.discountPercent !== '0')
  return (
    <Document title={draft ? 'Bozza di preventivo' : `Preventivo ${q.number}`} author={b.legalName || b.name} language="it">
      <Page size="A4" style={s.page}>
        {draft && (
          <Text style={s.watermark} fixed>
            BOZZA
          </Text>
        )}
        <View style={s.header}>
          <View>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
            {q.logo && <Image src={q.logo} style={s.logo} />}
            <Text style={s.businessName}>{b.legalName || b.name}</Text>
            {b.street && <Text>{b.street}</Text>}
            {place && <Text>{place}</Text>}
            {b.vatNumber && <Text>P. IVA {b.vatNumber}</Text>}
            {b.taxCode && b.taxCode !== b.vatNumber && <Text>C.F. {b.taxCode}</Text>}
            {(b.phone || b.email) && <Text style={s.muted}>{[b.phone, b.email].filter(Boolean).join(' · ')}</Text>}
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={s.title}>Preventivo</Text>
            <Text style={s.bold}>{draft ? 'Bozza' : `N. ${q.number}`}</Text>
            <Text>Data: {day(q.issuedOn)}</Text>
            {q.validUntil && <Text>Valido fino al {day(q.validUntil)}</Text>}
          </View>
        </View>

        <View style={s.boxes}>
          <View style={s.box}>
            <Text style={s.label}>Cliente</Text>
            {q.customer.company && <Text style={s.bold}>{q.customer.company}</Text>}
            {q.customer.name && (
              <Text style={q.customer.company ? undefined : s.bold}>{q.customer.company ? `Alla c.a. di ${q.customer.name}` : q.customer.name}</Text>
            )}
            {q.customer.address && <Text>{q.customer.address}</Text>}
            {q.customer.vatNumber && <Text>P. IVA {q.customer.vatNumber}</Text>}
            {q.customer.taxCode && q.customer.taxCode !== q.customer.vatNumber && <Text>C.F. {q.customer.taxCode}</Text>}
          </View>
          {q.title && (
            <View style={s.box}>
              <Text style={s.label}>Oggetto</Text>
              <Text>{q.title}</Text>
            </View>
          )}
        </View>

        <View style={s.tableHead} fixed>
          <Text style={s.cDesc}>Descrizione</Text>
          <Text style={s.cQty}>Quantità</Text>
          <Text style={s.cPrice}>Prezzo</Text>
          {anyDiscount && <Text style={s.cDisc}>Sconto</Text>}
          <Text style={s.cVat}>IVA</Text>
          <Text style={s.cTot}>Importo</Text>
        </View>
        {q.lines.map((l, i) => (
          <View key={i} style={s.row} wrap={false}>
            <View style={s.cDesc}>
              <Text>{l.name}</Text>
              {l.description && <Text style={s.muted}>{l.description}</Text>}
            </View>
            <Text style={s.cQty}>{qty(l.quantity, l.unit)}</Text>
            <Text style={s.cPrice}>{formatEuro(l.unitPriceCents)}</Text>
            {anyDiscount && <Text style={s.cDisc}>{l.discountPercent === '0' ? '' : `${l.discountPercent}%`}</Text>}
            <Text style={s.cVat}>{l.vatRate === 0 ? 'Es.' : `${l.vatRate}%`}</Text>
            <Text style={s.cTot}>{formatEuro(l.netCents)}</Text>
          </View>
        ))}

        <View style={s.summary} wrap={false}>
          {q.totals.discountCents > 0 && (
            <>
              <View style={s.sumRow}>
                <Text>Totale righe</Text>
                <Text>{formatEuro(q.totals.subtotalCents)}</Text>
              </View>
              <View style={s.sumRow}>
                <Text>Sconto {q.discountPercent}%</Text>
                <Text>−{formatEuro(q.totals.discountCents)}</Text>
              </View>
            </>
          )}
          {q.totals.byRate.map(r => (
            <View key={r.rate}>
              <View style={s.sumRow}>
                <Text>{r.rate === 0 ? 'Imponibile esente' : `Imponibile al ${r.rate}%`}</Text>
                <Text>{formatEuro(r.taxableCents)}</Text>
              </View>
              {r.rate === 0 ? (
                r.note && <Text style={[s.muted, { fontSize: 8 }]}>{r.note}</Text>
              ) : (
                <View style={s.sumRow}>
                  <Text>IVA {r.rate}%</Text>
                  <Text>{formatEuro(r.vatCents)}</Text>
                </View>
              )}
            </View>
          ))}
          <View style={s.total}>
            <Text>Totale</Text>
            <Text>{formatEuro(q.totals.totalCents)}</Text>
          </View>
        </View>

        {q.notes && (
          <View style={s.section} wrap={false}>
            <Text style={s.label}>Note</Text>
            <Text>{q.notes}</Text>
          </View>
        )}
        {q.terms && (
          <View style={s.section}>
            <Text style={s.label}>Condizioni</Text>
            <Text>{q.terms}</Text>
          </View>
        )}
        {b.iban && (
          <View style={s.section} wrap={false}>
            <Text style={s.label}>Pagamento</Text>
            <Text>IBAN {b.iban}</Text>
          </View>
        )}

        <View style={s.footer} fixed>
          <Text>{draft ? 'Bozza di preventivo' : `Preventivo ${q.number}`}</Text>
          <Text render={({ pageNumber, totalPages }) => `Pagina ${pageNumber} di ${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}

export async function quotePdf(q: QuoteSnapshot): Promise<Buffer> {
  return renderToBuffer(<QuoteDocument q={q} />)
}

/** "preventivo-2027-004.pdf", "preventivo-2027-004-v2.pdf", "bozza-preventivo.pdf". */
export const quotePdfName = (q: QuoteSnapshot) => (q.number === 'BOZZA' ? 'bozza-preventivo.pdf' : `preventivo-${q.number.replace(' ', '-')}.pdf`)
