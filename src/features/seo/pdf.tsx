import 'server-only'
import { Document, Image, Page, renderToBuffer, StyleSheet, Text, View } from '@react-pdf/renderer'
import { and, desc, eq, lt, ne } from 'drizzle-orm'
import type { Tx } from '@/db/client'
import { accounts, emailSettings, seoScans, seoSites, type BusinessData } from '@/db/schema'
import { fetchLogo } from '@/features/sales/logo'
import { problemsFirst, SEO_GROUPS, type SeoCheck, type SeoComparison, type SeoGroup } from './checks'
import { checkLine, GROUP_LABEL, scoreWord, STATUS_WORD } from './texts'

// The PDF for the customer (tappa 15, Task 4, choice 5A): cover with the site and the date, the score, the five
// groups, the problems in order with the simple explanation and how to fix them, the comparison with the analysis
// before; logo, colour and data of the business as in the quotes. Helvetica, built into every reader.

export type SeoReport = {
  business: BusinessData & { name: string }
  logo: string | null
  color: string
  site: { url: string; host: string; title: string | null }
  scan: { score: number; byGroup: Record<string, number | null>; checks: SeoCheck[]; finishedAt: Date; pages: number; truncated: boolean }
  before: { score: number; finishedAt: Date } | null
  comparison: SeoComparison | null
}

const INK = '#1d1a33'
const MUTED = '#625d80'
const LINE = '#d9d6e8'
const DEFAULT_COLOR = '#4f46e5'
/** Colours of the states, readable on white and also in black and white thanks to the words next to them. */
const STATE = { ok: '#17803d', warn: '#a15c07', ko: '#b42318' } as const

const s = StyleSheet.create({
  page: { paddingTop: 40, paddingBottom: 56, paddingHorizontal: 40, fontFamily: 'Helvetica', fontSize: 9.5, color: INK, lineHeight: 1.4 },
  bar: { position: 'absolute', top: 0, left: 0, right: 0, height: 6 },
  header: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 28 },
  logo: { maxWidth: 140, maxHeight: 56, objectFit: 'contain', marginBottom: 6 },
  bold: { fontFamily: 'Helvetica-Bold' },
  muted: { color: MUTED },
  title: { fontFamily: 'Helvetica-Bold', fontSize: 22, marginBottom: 4 },
  subtitle: { fontSize: 12, color: MUTED, marginBottom: 18 },
  scoreRow: { flexDirection: 'row', gap: 18, alignItems: 'center', marginBottom: 18 },
  scoreBox: { width: 120, height: 120, borderRadius: 60, borderWidth: 6, alignItems: 'center', justifyContent: 'center' },
  scoreNum: { fontFamily: 'Helvetica-Bold', fontSize: 38 },
  groups: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  group: { flex: 1, borderWidth: 1, borderColor: LINE, borderRadius: 4, padding: 8 },
  label: { fontSize: 7.5, color: MUTED, textTransform: 'uppercase', marginBottom: 2 },
  barTrack: { height: 4, backgroundColor: '#eceaf5', borderRadius: 2, marginTop: 4 },
  h2: { fontFamily: 'Helvetica-Bold', fontSize: 13, marginTop: 8, marginBottom: 8 },
  problem: { borderLeftWidth: 3, paddingLeft: 8, marginBottom: 10 },
  problemHead: { flexDirection: 'row', justifyContent: 'space-between' },
  small: { fontSize: 8.5 },
  fineRow: { flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 0.5, borderColor: LINE, paddingVertical: 3 },
  footer: { position: 'absolute', bottom: 24, left: 40, right: 40, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7.5, color: MUTED },
})

const day = (d: Date) => d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Rome' })
const titles = (ids: string[]) => ids.map(id => checkLine({ id, status: 'ko', data: {} }).title).join(', ')

/** The colour of the business when it is a plain hex colour, otherwise the default. */
export const pdfColor = (c: string | null | undefined) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : DEFAULT_COLOR)

function SeoDocument({ r }: { r: SeoReport }) {
  const b = r.business
  const { problems, fine } = problemsFirst(r.scan.checks)
  const place = [b.zip, b.city, b.province ? `(${b.province})` : null].filter(Boolean).join(' ')
  return (
    <Document title={`Analisi del sito ${r.site.host}`} author={b.legalName || b.name} language="it">
      <Page size="A4" style={s.page}>
        <View style={[s.bar, { backgroundColor: r.color }]} fixed />
        <View style={s.header}>
          <View>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
            {r.logo && <Image src={r.logo} style={s.logo} />}
            <Text style={s.bold}>{b.legalName || b.name}</Text>
            {place && <Text style={s.muted}>{place}</Text>}
            {(b.phone || b.email) && <Text style={s.muted}>{[b.phone, b.email].filter(Boolean).join(' · ')}</Text>}
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={s.muted}>Analisi del {day(r.scan.finishedAt)}</Text>
          </View>
        </View>

        <Text style={s.title}>Analisi del sito</Text>
        <Text style={s.subtitle}>
          {r.site.host}
          {r.site.title ? ` · ${r.site.title}` : ''}
        </Text>

        <View style={s.scoreRow}>
          <View style={[s.scoreBox, { borderColor: r.color }]}>
            <Text style={s.scoreNum}>{r.scan.score}</Text>
            <Text style={s.muted}>su 100</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[s.bold, { fontSize: 14 }]}>{scoreWord(r.scan.score)}</Text>
            <Text>
              {problems.length === 0
                ? 'Non abbiamo trovato problemi.'
                : `Abbiamo trovato ${problems.length === 1 ? 'una cosa da sistemare' : `${problems.length} cose da sistemare`}, in ordine di importanza qui sotto.`}
            </Text>
            <Text style={s.muted}>
              {r.scan.pages === 1 ? 'Abbiamo visto la pagina iniziale.' : `Abbiamo visto ${r.scan.pages} pagine del sito.`}
              {r.scan.truncated ? ' Il sito è grande: l’analisi si è fermata prima di vederlo tutto.' : ''}
            </Text>
            {r.before && r.comparison && (
              <Text style={{ marginTop: 6 }}>
                Rispetto all’analisi del {day(r.before.finishedAt)} ({r.before.score}):{' '}
                {r.comparison.delta > 0 ? `+${r.comparison.delta} punti` : r.comparison.delta < 0 ? `${r.comparison.delta} punti` : 'punteggio uguale'}
                {r.comparison.fixed.length ? `. Risolti: ${titles(r.comparison.fixed)}` : ''}
                {r.comparison.added.length ? `. Nuovi problemi: ${titles(r.comparison.added)}` : ''}.
              </Text>
            )}
          </View>
        </View>

        <View style={s.groups}>
          {SEO_GROUPS.map((g: SeoGroup) => {
            const v = r.scan.byGroup[g]
            return (
              <View key={g} style={s.group}>
                <Text style={s.label}>{GROUP_LABEL[g]}</Text>
                <Text style={[s.bold, { fontSize: 13 }]}>{v === null || v === undefined ? '—' : v}</Text>
                <View style={s.barTrack}>
                  {v !== null && v !== undefined && <View style={{ width: `${v}%`, height: 4, borderRadius: 2, backgroundColor: r.color }} />}
                </View>
              </View>
            )
          })}
        </View>

        {problems.length > 0 && <Text style={s.h2}>Cosa sistemare, in ordine di importanza</Text>}
        {problems.map(c => {
          const l = checkLine(c)
          return (
            <View key={c.id} style={[s.problem, { borderColor: STATE[c.status] }]} wrap={false}>
              <View style={s.problemHead}>
                <Text style={s.bold}>{l.title}</Text>
                <Text style={[s.small, { color: STATE[c.status] }]}>{STATUS_WORD[c.status]}</Text>
              </View>
              <Text>{l.text}</Text>
              {l.why && (
                <Text style={[s.small, s.muted]}>
                  <Text style={s.bold}>Perché conta: </Text>
                  {l.why}
                </Text>
              )}
              {l.fix && (
                <Text style={s.small}>
                  <Text style={s.bold}>Come si risolve: </Text>
                  {l.fix}
                </Text>
              )}
            </View>
          )
        })}

        {fine.length > 0 && <Text style={s.h2}>Cose a posto</Text>}
        {fine.map(c => (
          <View key={c.id} style={s.fineRow} wrap={false}>
            <Text>{checkLine(c).title}</Text>
            <Text style={[s.small, { color: STATE.ok }]}>{STATUS_WORD.ok}</Text>
          </View>
        ))}

        <View style={s.footer} fixed>
          <Text>
            {b.legalName || b.name} · Analisi di {r.site.host}
          </Text>
          <Text render={({ pageNumber, totalPages }) => `Pagina ${pageNumber} di ${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}

/**
 * What the PDF shows, read in the transaction given (of the user for the download, of the mail role for the email).
 * `scanId` null: the last finished analysis of the site.
 */
export async function seoReportData(tx: Tx, accountId: string, siteId: string, scanId: string | null = null): Promise<SeoReport | null> {
  const [site] = await tx
    .select({ url: seoSites.url, host: seoSites.host, title: seoSites.title })
    .from(seoSites)
    .where(and(eq(seoSites.accountId, accountId), eq(seoSites.id, siteId)))
  if (!site) return null
  const [scan] = await tx
    .select()
    .from(seoScans)
    .where(and(eq(seoScans.accountId, accountId), eq(seoScans.siteId, siteId), eq(seoScans.status, 'done'), scanId ? eq(seoScans.id, scanId) : undefined))
    .orderBy(desc(seoScans.finishedAt))
    .limit(1)
  if (!scan || scan.score === null || !scan.finishedAt) return null
  const [before] = await tx
    .select({ score: seoScans.score, finishedAt: seoScans.finishedAt })
    .from(seoScans)
    .where(and(eq(seoScans.siteId, siteId), eq(seoScans.status, 'done'), ne(seoScans.id, scan.id), lt(seoScans.finishedAt, scan.finishedAt)))
    .orderBy(desc(seoScans.finishedAt))
    .limit(1)
  const [acc] = await tx.select({ name: accounts.name, business: accounts.business }).from(accounts).where(eq(accounts.id, accountId))
  const [brand] = await tx
    .select({ logoUrl: emailSettings.logoUrl, color: emailSettings.primaryColor })
    .from(emailSettings)
    .where(eq(emailSettings.accountId, accountId))
  return {
    business: { ...(acc?.business ?? {}), name: acc?.name ?? '' },
    logo: await fetchLogo(brand?.logoUrl ?? null),
    color: pdfColor(brand?.color),
    site,
    scan: {
      score: scan.score,
      byGroup: scan.byGroup ?? {},
      checks: (scan.checks ?? []) as SeoCheck[],
      finishedAt: scan.finishedAt,
      pages: scan.pages?.length ?? 1,
      truncated: scan.truncated,
    },
    before: before && before.score !== null && before.finishedAt ? { score: before.score, finishedAt: before.finishedAt } : null,
    comparison: scan.comparison ?? null,
  }
}

export async function seoPdf(r: SeoReport): Promise<Buffer> {
  return renderToBuffer(<SeoDocument r={r} />)
}

export const seoPdfName = (r: SeoReport) => `analisi-${r.site.host.replace(/[^a-z0-9.-]/gi, '')}-${r.scan.finishedAt.toISOString().slice(0, 10)}.pdf`
