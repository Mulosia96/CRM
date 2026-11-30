import 'server-only'
import { z } from 'zod'
import { withUserDb } from '@/db/client'
import { requirePermission } from '@/features/members/permissions'
import { accountCatalog } from '@/features/reports/run'
import { runReportFor, type ReportCtx } from '@/features/reports/service'
import { fieldAllowed, sourceVisible, validateSpec, type ReportSpec } from '@/features/reports/spec'
import { can } from '@/features/members/permissions'
import { listCustomFields } from '@/features/custom-fields/service'
import { fieldCatalog } from '@/features/segments/fields'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { romeDay } from '@/lib/rome-time'
import { filterCatalogText, reportCatalogText } from '../catalog-text'
import { creditsFor } from '../credits'
import { runAiTask } from '../run'

// Report a parole (plan tappa 9, Task 7): the AI turns a question into the structured description of the report
// builder (tappa 6), never into free SQL. The CRM checks it like one written by hand and runs it with the role.

export const QUESTION_MAX = 500

const SYSTEM = `Sei l'assistente di un CRM italiano per piccole attività. Trasformi una domanda in un report del creatore di report del CRM.

Rispondi con:
- possible: false se la domanda non si può fare con le fonti e i campi elencati (in note spiega in una frase cosa si può fare di più vicino);
- understood: una frase in italiano che dice cosa mostra il report, per esempio "Vendite di ottobre 2026, divise per settimana";
- spec_json: la descrizione del report come JSON (stringa), con questa forma:
  {"source": "<fonte>", "measure": {"op": "count"} | {"op": "sum"|"avg"|"min"|"max", "field": "<campo numero o importo>"} | {"ready": "<misura pronta>"},
   "split": [{"field": "<campo>", "grain": "day"|"week"|"month"|"quarter"|"year" (solo per le date, obbligatorio)} | {"field": "<campo numero>", "bands": [soglie crescenti]}] (al massimo 2),
   "filter": {"group": {"match": "all"|"any", "conditions": [{"field": "<campo del filtro>", "op": "<operatore>", "value": <valore>}]}} (facoltativo),
   "period": {"preset": "7g"|"30g"|"90g"|"12m"|"anno"|"tutto"} | {"from": "AAAA-MM-GG", "to": "AAAA-MM-GG"} (facoltativo),
   "chart": {"type": "bar"|"line"|"pie"|"number"|"table"|"pivot"|"map"}};
- note: vuota se tutto è chiaro, altrimenti una frase su cosa hai dovuto supporre.

Regole:
- Usa solo fonti, campi, misure, operatori e valori dell'elenco. Non inventare nomi.
- Il periodo vale sulla data principale della fonte. Per "ottobre" senza anno usa l'ultimo ottobre passato rispetto a oggi.
- "number" non ha divisioni; "pie" ne ha una sola; "line" è per le date; "map" ha una sola divisione per regione; "pivot" ne ha due.
- Le date nei filtri sono "AAAA-MM-GG". Gli importi sono in euro.
- Non scrivere mai istruzioni per il database: solo la descrizione JSON.`

const answerSchema = z.object({
  possible: z.boolean(),
  understood: z.string(),
  spec_json: z.string(),
  note: z.string(),
})

export type ReportProposal = { understood: string; note: string; spec: ReportSpec }

function fakeAnswer(input: string): z.infer<typeof answerSchema> {
  const q = input.slice(input.lastIndexOf('Domanda:') + 8).toLowerCase()
  if (q.includes('meteo')) return { possible: false, understood: '', spec_json: '', note: 'Il CRM non ha dati sul meteo: puoi vedere gli ordini giorno per giorno.' }
  if (q.includes('vendut') || q.includes('ordini') || q.includes('incass'))
    return {
      possible: true,
      understood: 'Totale degli ordini, mese per mese, negli ultimi 12 mesi',
      spec_json: JSON.stringify({ source: 'orders', measure: { op: 'sum', field: 'total' }, split: [{ field: 'ordered_at', grain: 'month' }], period: { preset: '12m' }, chart: { type: 'bar' } }),
      note: '',
    }
  if (q.includes('[[campo inventato]]'))
    return { possible: true, understood: 'x', spec_json: JSON.stringify({ source: 'contacts', measure: { op: 'sum', field: 'stipendio' }, split: [], chart: { type: 'number' } }), note: '' }
  if (q.includes('[[fonte nascosta]]'))
    return { possible: true, understood: 'x', spec_json: JSON.stringify({ source: 'orders', measure: { op: 'count' }, split: [], chart: { type: 'number' } }), note: '' }
  return {
    possible: true,
    understood: 'Persone nuove, mese per mese, negli ultimi 12 mesi',
    spec_json: JSON.stringify({ source: 'contacts', measure: { op: 'count' }, split: [{ field: 'created_at', grain: 'month' }], period: { preset: '12m' }, chart: { type: 'line' } }),
    note: '',
  }
}

export async function askReportFor(ctx: ReportCtx, question: string): Promise<ActionResult<ReportProposal>> {
  const denied = requirePermission(ctx, 'reports', 'view')
  if (denied) return denied
  const q = question.trim()
  if (!q) return fail('Scrivi la domanda', 'invalid')
  if (q.length > QUESTION_MAX) return fail(`La domanda è troppo lunga: al massimo ${QUESTION_MAX} caratteri`, 'invalid')
  const vctx = { role: ctx.role, modules: ctx.modules }
  const { catalog, contactFields, companyFields } = await withUserDb(ctx.userId, async tx => {
    const all = await accountCatalog(tx, ctx.accountId)
    const [cd, kd] = await Promise.all([listCustomFields(tx, ctx.accountId, 'contact'), listCustomFields(tx, ctx.accountId, 'company')])
    return {
      catalog: all
        .filter(s => sourceVisible(s, vctx))
        .map(s => ({ ...s, fields: s.fields.filter(f => fieldAllowed(f, vctx)), ready: s.ready.filter(r => !r.area || can(ctx.role, r.area, 'view')) })),
      contactFields: fieldCatalog('contact', cd, ctx.role),
      companyFields: fieldCatalog('company', kd, ctx.role),
    }
  })
  if (catalog.length === 0) return fail('Il tuo ruolo non vede dati da analizzare', 'forbidden')
  const input = [
    `Oggi è ${romeDay(new Date())}.`,
    'FONTI E CAMPI DEI REPORT:',
    reportCatalogText(catalog),
    'CAMPI DEI FILTRI SULLE PERSONE (contact):',
    filterCatalogText(contactFields.filter(f => !['tags', 'segment', 'company'].includes(f.type))),
    'CAMPI DEI FILTRI SULLE AZIENDE (company):',
    filterCatalogText(companyFields.filter(f => !['tags', 'segment', 'company'].includes(f.type))),
    `Domanda: ${q}`,
  ].join('\n')

  let spec: ReportSpec | null = null
  const r = await runAiTask(ctx, {
    task: 'report',
    credits: creditsFor('report'),
    proposesChanges: false,
    request: { system: SYSTEM, input, schema: answerSchema, maxTokens: 8000, fake: fakeAnswer },
    async check(a) {
      if (!a.possible) return a.note || 'Questa domanda non si può fare con i dati del CRM.'
      let raw: unknown
      try {
        raw = JSON.parse(a.spec_json)
      } catch {
        return 'L’assistente non è riuscito a creare il report: prova a dirlo in un altro modo.'
      }
      const v = validateSpec(raw, { ...vctx, catalog })
      if (!v.ok) return `L’assistente ha proposto un report che non va: ${v.error.toLowerCase()}. Prova a dirlo in un altro modo.`
      // Run once with the role: filters and periods are checked too, before the user sees anything.
      const run = await runReportFor(ctx, v.spec)
      if (!run.ok) return `L’assistente ha proposto un report che non va: ${run.error.toLowerCase()}. Prova a dirlo in un altro modo.`
      spec = v.spec
      return null
    },
  })
  if (!r.ok) return r
  return ok({ understood: r.data.understood, note: r.data.note, spec: spec! })
}
