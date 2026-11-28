# Tappa 6 — Report e dashboard: piano di sviluppo

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** l'attività vede tutti i suoi numeri nel grafico più adatto, senza chiedere a un tecnico. Si coprono le tre parti del design (§7):

1. **Creatore di report:** si sceglie cosa analizzare, cosa misurare, come dividere i risultati (su uno o due livelli, compresi posizione geografica, fasce di valore e tempo), i filtri e il periodo.
2. **Grafici:** barre (verticali, orizzontali, impilate), linee, torta o ciambella, numero singolo con il confronto, tabella, **tabella pivot** e **mappa dell'Italia**. Il tipo si cambia con un clic, senza rifare il report.
3. **Dashboard:** più report su una pagina, spostabili e ridimensionabili, con un filtro di periodo per tutta la pagina, **dashboard pronte** (Vendite, Clienti, Fedeltà, Campagne e automazioni), visibilità per ruoli, export in Excel e immagine. La **pagina iniziale** diventa una dashboard personalizzabile, con "Da fare oggi" sempre in cima.

La tappa **non richiede il dominio, Amazon SES né il CRM online**: si sviluppa e si prova tutta in locale.

**Architecture:** stesse fondamenta delle tappe 1–5:
- Next.js 16, Drizzle, Supabase con RLS;
- servizi `*For(ctx)` dietro server action sottili;
- permessi con `requirePermission` nei servizi, `permissionPolicies` nel database, `guard` nelle pagine. La parte `reports` (view, edit, delete, export) esiste già nel catalogo della tappa 3 e qui si usa per la prima volta.

**Descrizione strutturata del report** [scelta di Claude]: un report è un oggetto JSON (`ReportSpec`), controllato con zod, che il CRM traduce in **una sola query SQL aggregata** (`compileReport`). Niente SQL scritto dall'utente. È la stessa descrizione che l'assistente IA della tappa 9 produrrà a partire da una domanda a parole (design principale §5.13).

```ts
type ReportSpec = {
  source: 'contacts' | 'companies' | 'orders' | 'order_lines' | 'loyalty' | 'emails' | 'automations' | 'lists'
  measure: { op: 'count' | 'sum' | 'avg' | 'min' | 'max'; field?: string } | { ready: string } // es. "tasso di clic"
  split: { field: string; bucket?: TimeGrain | Bands }[] // 0, 1 o 2 livelli
  filter?: { group: FilterGroup } | { segmentId: string } | { listId: string }
  period?: { field: string; preset: '7g' | '30g' | '90g' | '12m' | 'anno' | 'tutto' } | { field: string; from: string; to: string }
  chart: { type: ChartType; stacked?: boolean; horizontal?: boolean; donut?: boolean; mapLevel?: 'region' | 'province' }
}
```

- Ogni fonte ha un **catalogo di campi** (come `fieldCatalog` dei segmenti): quello che non c'è nel catalogo viene rifiutato. I filtri sulle persone e sulle aziende riusano `compileFilter`, quindi un report e un segmento si filtrano allo stesso modo.
- La query gira con `withUserDb`, quindi con le regole RLS dell'utente. In più un ruolo vede solo le fonti e i campi delle parti che può vedere (ordini, fedeltà, campagne, automazioni), con `fieldVisible`.
- Il risultato è sempre una tabella `{ columns, rows }`: ogni grafico è solo un modo di disegnarla. Per questo il tipo di grafico si cambia senza rifare la query.

**Grafici** [scelta di Claude]: componenti SVG scritti in casa, come il grafico settimanale della pagina iniziale (`src/components/dashboard/bar-chart.tsx`). Niente libreria: i colori restano token di `globals.css`, i due temi funzionano da soli, e ogni grafico ha una descrizione a parole e la tabella dei dati per chi usa un lettore di schermo.

**Tech Stack:** come le tappe 1–5. Già presenti e riusati: `exceljs` (Excel), `@dnd-kit` (spostamento dei riquadri). Nuovo solo un file di dati: i **confini di regioni e province** semplificati (ISTAT, licenza CC BY), convertiti una volta in percorsi SVG e salvati nel repository con l'attribuzione.

**Spec:** [`docs/superpowers/specs/2026-11-02-aspetto-ruoli-email-automazioni-report-design.md`](../specs/2026-11-02-aspetto-ruoli-email-automazioni-report-design.md):
- §7 (creatore di report, grafici, dashboard);
- §4 (permessi);
- §8, riga "6. Report e dashboard".

Insieme al design principale [`2026-10-17-crm-design.md`](../specs/2026-10-17-crm-design.md): §5.12 (report), §5.13 (descrizione strutturata per l'IA), §6.3 (velocità).

Decisioni delle tappe precedenti: registri [tappa 1](2026-10-17-tappa-1-registro-esecuzione.md), [tappa 2](2026-10-18-tappa-2-registro-esecuzione.md), [tappa 3](2026-11-02-tappa-3-registro.md), [tappa 4](2026-11-03-tappa-4-registro.md), piano della [tappa 5](2026-11-27-tappa-5-automazioni.md) (i risultati delle automazioni e le vendite generate con "vince l'ultimo clic" diventano fonti dei report).

## Global Constraints

Valgono tutti i Global Constraints delle tappe 1–5: colori solo come token; `PageHeader`, `Panel` ed `EmptyState`; permessi in servizi, RLS e pagine; accessibilità a 0 problemi; italiano, euro, ora di Roma. In più:

- **Permessi** (parte `reports`):
  - `view` apre i report e le dashboard che gli sono mostrati;
  - `edit` crea e modifica report e dashboard, e sceglie a quali ruoli mostrarli;
  - `delete` cancella un report o una dashboard;
  - `export` scarica in Excel e come immagine.
  - **Le fonti seguono le altre parti:** un report sugli ordini si vede solo con `orders.view`, uno sulla fedeltà con `loyalty_desk.view`, su email e campagne con `campaigns.view`, sulle automazioni con `automations.view`. Su una dashboard, un riquadro di una fonte vietata mostra "Non hai accesso a questi dati", senza numeri.
  - Il menu mostra "Report" a chi ha `reports.view`, nel gruppo principale.
- **Visibilità delle dashboard** (design §7.3): chi crea una dashboard sceglie i ruoli a cui mostrarla, tra quelli che hanno `reports.view`. Il titolare le vede tutte. Lo stesso vale per i report salvati che non stanno in nessuna dashboard [scelta di Claude]. Il controllo è anche nella policy RLS, non solo nella pagina.
- **Velocità** (design §7.3): un report su **25.000 contatti e 50.000 ordini** si apre in meno di **2 secondi**. Ogni query di report ha un `statement_timeout` di 10 secondi, e se lo supera la pagina dice "Questo report è troppo pesante: restringi il periodo o i filtri" invece di bloccarsi.
- **Limiti tecnici** [scelta di Claude]:
  - al massimo 2 livelli di divisione;
  - 50 colonne in una pivot e 1.000 righe in una tabella (oltre: "e altre N", con l'export completo fino a 100.000 righe);
  - torte con al massimo 8 fette (le altre vanno in "Altro");
  - 24 riquadri per dashboard e 50 dashboard per attività.
- **Ora di Roma** per tutte le divisioni nel tempo (giorno, settimana da lunedì, mese, trimestre, anno) e per i periodi.
- **Soldi:** si salvano in centesimi e si mostrano in euro. Le fasce di valore si scrivono in euro.
- **Testi:** italiano semplice. Nell'interfaccia "report", "dashboard", "riquadro", "dividi per", "misura"; mai "query", "dimensione", "metrica", "aggregazione".

## Review Focus

1. **Nessun SQL dall'esterno.** Un `ReportSpec` con un campo che non è nel catalogo, un'operazione su un campo di testo (somma di "Nome"), un `segmentId` di un'altra attività o una fascia malformata viene rifiutato prima di arrivare al database. → test nel Task 2.
2. **Separazione e permessi.**
   - Report e dashboard sono separati per account.
   - Un ruolo senza `orders.view` non ottiene il totale venduto né chiamando il server né aprendo una dashboard condivisa con lui.
   - Una dashboard mostrata solo a "Marketing" non si apre dal ruolo "Cassa", neanche col link diretto o chiamando il database.

   → test nei Task 1, 2 e 9.
3. **Numeri giusti.** Gli stessi numeri della pagina iniziale e dei risultati di campagne e automazioni: vendite solo da ordini completati, vendite generate con "vince l'ultimo clic", persone nel cestino escluse, contatti uniti contati una volta. → test nei Task 3 e 4.
4. **Tempo.** Una settimana va da lunedì a domenica di Roma; un ordine alle 00:30 del 1° novembre ora di Roma cade in novembre, anche se in UTC è ancora ottobre. Il cambio d'ora non sposta niente. → test nel Task 3.
5. **Velocità.** Il report "vendite per mese e per regione" su 25.000 contatti e 50.000 ordini risponde in meno di 2 secondi, sul database locale. → test nel Task 13.
6. **Dati vuoti e strani.** Nessun ordine, una sola persona, province scritte male ("mi", "Milano", "MILANO"), valori negativi (resi): nessun errore, grafici leggibili, "Senza provincia" e "Altro" dove serve. → test nei Task 3, 5 e 7.

---

### Task 1: Tabelle, permessi e separazione

**Files:**
- Create:
  - `src/db/schema/reports.ts`: `reports` (id, account_id, name, description, spec jsonb, visible_to text[] dei ruoli, created_by, timestamps, deleted_at), `dashboards` (id, account_id, name, kind `custom` | `home`, owner_user_id per la pagina iniziale personale, visible_to, period, timestamps), `dashboard_tiles` (id, account_id, dashboard_id, report_id, position, width 1–12, height 1–4, title_override);
  - migrazione generata con `npm run db:generate`; migrazione SQL per le policy di visibilità.
- Modify: `src/db/schema/index.ts`.
- Test: `tests/integration/reports-tables.test.ts`.

- [ ] **Step 1:** tabelle con `account_id` e RLS. Le policy usano `permissionPolicies('reports')` e in più, per `select`, "titolare, oppure creatore, oppure il mio ruolo è in `visible_to`". La pagina iniziale personale (`kind = 'home'`) la vede solo il suo utente.
- [ ] **Step 2:** test di separazione: un utente di un'altra attività non vede né modifica report, dashboard o riquadri; un ruolo fuori da `visible_to` non legge la dashboard; il titolare le legge tutte.
- [ ] **Step 3:** voci del registro delle attività: `report_created`, `report_deleted`, `dashboard_created`, `dashboard_shared` (cambio dei ruoli), `dashboard_deleted`.
- [ ] **Step 4:** commit `feat(report): tabelle, permessi e separazione`.

### Task 2: Descrizione del report e controllo

**Files:**
- Create: `src/features/reports/spec.ts` (tipi e schema zod di `ReportSpec`), `src/features/reports/catalog.ts` (catalogo dei campi per fonte, con tipo, etichetta e a quale parte appartiene), `src/features/reports/spec.test.ts`.

- [ ] **Step 1:** il catalogo, fonte per fonte:
  - **Persone:** i campi di `fieldCatalog('contact')` (compresi campi personalizzati ed etichette), più **città, provincia, regione**, origine, livello fedeltà, "speso in tutto", "ordini in tutto", consenso, iscritto alla fedeltà, data di creazione.
  - **Aziende:** i campi di `fieldCatalog('company')`, più settore, provincia, regione, **fatturato annuo** (Task 6), numero di persone collegate, speso dagli ordini.
  - **Ordini:** data, stato, canale, totale, pagato, punti; e della persona: provincia, regione, origine, livello, etichette.
  - **Righe degli ordini:** prodotto (nome), quantità, prezzo, totale riga, premio sì/no; più la data e il canale dell'ordine.
  - **Punti fedeltà:** movimenti (data, tipo, punti), premi riscattati, livello delle persone.
  - **Email e campagne:** per campagna o automazione: inviate, consegnate, aperte, cliccate, disiscritte, non partite con motivo; vendite generate.
  - **Automazioni:** entrate, dentro, alla fine, uscite con motivo, per automazione e per settimana.
  - **Mailing list:** iscritti, nuovi iscritti, disiscritti per lista e nel tempo.
- [ ] **Step 2:** **misure pronte** dove la somma non basta: "tasso di apertura", "tasso di clic", "spesa media per cliente", "ordini per cliente", "clienti che tornano". Sono calcolate dal CRM, non scritte dall'utente.
- [ ] **Step 3:** il controllo (`validateSpec(spec, ctx)`):
  - campo esistente nel catalogo della fonte e visibile al ruolo;
  - operazione adatta al tipo (somma e media solo su numeri e soldi);
  - divisione nel tempo solo su date; fasce solo su numeri e soldi (da 2 a 10 fasce, crescenti);
  - segmento o lista dell'attività e della stessa fonte (un segmento di aziende non filtra gli ordini delle persone);
  - grafico compatibile con i dati (mappa solo con regione o provincia, pivot solo con due divisioni, numero singolo solo senza divisioni o con il tempo).
- [ ] **Step 4:** test unitari per ogni regola, compresi i casi di rifiuto del Review Focus 1.
- [ ] **Step 5:** commit `feat(report): descrizione del report e controllo`.

### Task 3: Dal report alla query

**Files:**
- Create: `src/features/reports/compile.ts`, `src/features/reports/run.ts` (`runReport(tx, ctx, spec, { periodOverride })`), `tests/integration/reports-run.test.ts`.

- [ ] **Step 1:** `compileReport` produce una query `select <divisioni>, <misura> from <fonte> join ... where <account, cestino, filtro, periodo> group by <divisioni>`:
  - tempo con `date_trunc` sull'ora di Roma (`at time zone 'Europe/Rome'`), settimana da lunedì;
  - fasce con `case when … then …` e un'etichetta leggibile ("fino a 10.000 €", "10.000–50.000 €", "oltre 50.000 €");
  - filtro con `compileFilter` sulle persone o le aziende collegate alla riga;
  - periodo sul campo di data della fonte.
- [ ] **Step 2:** le righe dei periodi vuoti si riempiono (un mese senza ordini è uno 0, non un buco nella linea).
- [ ] **Step 3:** **confronto con il periodo prima** per il numero singolo, con la stessa regola della pagina iniziale (`windows` in `src/features/home/stats.ts`).
- [ ] **Step 4:** `statement_timeout` di 10 secondi dentro la transazione; il superamento diventa un errore leggibile.
- [ ] **Step 5:** test di integrazione:
  - numeri uguali alla pagina iniziale (vendite 30 giorni, clienti nuovi) e ai risultati di campagne e automazioni (Review Focus 3);
  - ordine alle 00:30 del 1° novembre di Roma conteggiato in novembre; settimane attorno al 25 ottobre 2026 (cambio d'ora) giuste;
  - persone nel cestino escluse; resi con importi negativi sommati senza errori;
  - ruolo senza `orders.view`: rifiutato.
- [ ] **Step 6:** commit `feat(report): dal report alla query`.

### Task 4: Fonti "Email e campagne", "Automazioni", "Mailing list"

**Files:**
- Modify: `src/features/reports/compile.ts`, `src/features/campaigns/report.ts` (estrarre in funzioni comuni i filtri `OUTCOME_FILTER` e le vendite generate, senza cambiare i numeri), `src/features/automations/report.ts`.
- Test: `tests/integration/reports-email.test.ts`.

- [ ] **Step 1:** le tre fonti riusano le regole già scritte per i risultati delle tappe 4 e 5 (stesse colonne di stato, stessa attribuzione "vince l'ultimo clic"), così un numero non può essere diverso tra la pagina della campagna e un report.
- [ ] **Step 2:** test: per una campagna e un'automazione di prova, i numeri del report coincidono con quelli di `campaignReport` e `automationReport`.
- [ ] **Step 3:** commit `feat(report): fonti email, automazioni e liste`.

### Task 5: Posizione geografica

**Files:**
- Create: `src/lib/italy.ts` (le 107 province: sigla, nome, regione; le 20 regioni), `src/lib/italy.test.ts`; migrazione SQL con la funzione `italy_province(text)` e la tabella di sola lettura `italy_provinces` (sigla, nome, regione), senza `account_id` perché uguale per tutti.
- Modify: `src/features/reports/catalog.ts`.

- [ ] **Step 1:** dalla provincia scritta nella scheda si ricava la sigla, accettando sigla o nome, maiuscole, minuscole e accenti ("mi", "Milano", "MILANO", "Forlì-Cesena", "Forli Cesena"). Quello che non si riconosce va in "Senza provincia". La regione si ricava dalla provincia (design §7.1).
- [ ] **Step 2:** la città si divide così com'è scritta, con maiuscole uniformate ("roma" e "Roma" insieme).
- [ ] **Step 3:** test unitari della normalizzazione e test di integrazione "clienti per regione".
- [ ] **Step 4:** commit `feat(report): provincia e regione`.

### Task 6: Fatturato annuo delle aziende

**Files:**
- Modify: `src/db/schema/contacts.ts` (`companies.annual_revenue_cents`, intero, facoltativo), scheda e modulo dell'azienda, import delle aziende (colonna "Fatturato annuo"), export, `src/features/segments/fields.ts` (filtro "Fatturato annuo (€)"), `src/features/gdpr` (export dei dati).
- Test: integrazione su modulo, import e filtro.

- [ ] **Step 1:** campo standard "Fatturato annuo" nella scheda dell'azienda (design §7.1), in euro, non negativo.
- [ ] **Step 2:** si importa, si esporta, si filtra nei segmenti, ed è nel catalogo dei report con le fasce.
- [ ] **Step 3:** per le persone il valore resta lo **speso** calcolato dagli ordini (come nei filtri della tappa 2).
- [ ] **Step 4:** commit `feat(aziende): fatturato annuo`.

### Task 7: I grafici

**Files:**
- Create: in `src/components/reports/`: `chart.tsx` (sceglie il disegno dal tipo), `bars.tsx`, `lines.tsx`, `pie.tsx`, `big-number.tsx`, `table.tsx`, `pivot.tsx`, `italy-map.tsx`, `legend.tsx`, `describe.ts` (frase per i lettori di schermo), `suggest.ts` (grafico consigliato); `src/components/reports/italy-paths.json` (confini semplificati) e lo script che lo genera, `scripts/italy-map.ts`, con l'attribuzione ISTAT in `docs/attribuzioni.md`.
- Modify: `src/app/globals.css` (token `--chart-1` … `--chart-8` nei due temi).
- Test: unitari per scale, impilamento, "Altro" nelle torte, totali della pivot, `suggest`, `describe`.

- [ ] **Step 1:** **colori**: otto colori per le serie, scelti per essere distinguibili anche da chi confonde rosso e verde, con contrasto sufficiente sui due sfondi; la mappa usa una scala di un solo colore, dal chiaro allo scuro. Un controllo automatico verifica contrasto e distanza tra i colori.
- [ ] **Step 2:** **barre** verticali e orizzontali, anche impilate; **linee** con i punti; **torta e ciambella** (massimo 8 fette, il resto in "Altro"); **numero singolo** con la freccia e "rispetto a …"; **tabella** ordinabile; **pivot** con una divisione nelle righe, l'altra nelle colonne e i totali di riga e di colonna; **mappa** per regione o provincia, con la legenda delle fasce di colore e il valore al passaggio del mouse o al tocco.
- [ ] **Step 3:** grafico consigliato (design §7.2): linee per il tempo, mappa per regione o provincia, pivot per due divisioni senza tempo, barre orizzontali per più di 8 voci, numero singolo senza divisioni. L'utente può sempre cambiarlo.
- [ ] **Step 4:** accessibilità: ogni grafico è un `figure` con una frase che lo descrive ("Vendite per mese nel 2026, in crescita; il mese più alto è ottobre con 12.400 €") e un pulsante "Mostra come tabella". Le serie non si distinguono solo per colore (motivi o etichette diretti sulle linee).
- [ ] **Step 5:** sul telefono i grafici si adattano alla larghezza; la pivot scorre in orizzontale dentro il suo riquadro, non la pagina.
- [ ] **Step 6:** commit `feat(report): grafici, pivot e mappa`.

### Task 8: Il creatore di report

**Files:**
- Create: `src/app/(app)/report/page.tsx` (elenco: dashboard e report), `src/app/(app)/report/nuovo/page.tsx`, `src/app/(app)/report/[id]/page.tsx`, `src/components/reports/report-builder.tsx`, `src/features/reports/service.ts` (`saveReportFor`, `deleteReportFor`, `duplicateReportFor`, `runReportFor`), `src/features/reports/actions.ts`.
- Test: integrazione sul servizio; e2e nel Task 14.

- [ ] **Step 1:** il creatore, in una colonna di scelte e un'anteprima che si aggiorna:
  1. **Cosa vuoi analizzare?** (le fonti visibili al ruolo, con una frase d'esempio ciascuna);
  2. **Cosa vuoi misurare?** (quanti, somma, media, minimo, massimo di un campo, o una misura pronta);
  3. **Dividi per** (facoltativo, fino a due livelli; per le date si sceglie giorno, settimana, mese, trimestre o anno; per numeri e soldi si possono scrivere le fasce);
  4. **Filtra** con lo stesso costruttore dei segmenti (`FilterBuilder`), oppure "Solo il segmento …" o "Solo la lista …";
  5. **Periodo**;
  6. **Grafico**, con il consigliato già scelto e gli altri a un clic.
- [ ] **Step 2:** "Salva il report" con nome e descrizione; "Duplica"; "Elimina" con conferma (`reports.delete`). Chi ha solo `view` apre i report e cambia il grafico e il periodo per sé, senza salvare.
- [ ] **Step 3:** **dal grafico alle persone**: un clic su una barra, una fetta o una cella apre l'elenco delle persone o delle aziende dietro quel numero, quando la fonte lo permette, con "Crea un segmento con queste persone" (come nei risultati delle automazioni).
- [ ] **Step 4:** sul telefono il creatore funziona in una sola colonna; il report salvato si apre e si legge bene.
- [ ] **Step 5:** commit `feat(report): creatore di report`.

### Task 9: Dashboard componibili

**Files:**
- Create: `src/app/(app)/report/dashboard/[id]/page.tsx`, `src/components/reports/dashboard-grid.tsx`, `src/features/reports/dashboards.ts` (`saveDashboardFor`, `addTileFor`, `moveTilesFor`, `resizeTileFor`, `removeTileFor`, `shareDashboardFor`, `deleteDashboardFor`).
- Test: integrazione su servizio e visibilità.

- [ ] **Step 1:** griglia a 12 colonne sul computer, una colonna sul telefono. Ogni riquadro ha una larghezza (piccolo 3, medio 6, grande 9, intero 12) e un'altezza (da 1 a 4).
- [ ] **Step 2:** **spostare e ridimensionare** (design §7.3): trascinando con `@dnd-kit`, e anche da tastiera con i pulsanti del riquadro "Sposta prima", "Sposta dopo", "Più largo", "Più stretto", "Più alto", "Più basso". La disposizione si salva da sola.
- [ ] **Step 3:** "Aggiungi un riquadro": da un report salvato o creandone uno nuovo sul posto.
- [ ] **Step 4:** **filtro di periodo** in alto, che vale per i riquadri che usano il tempo; i riquadri senza tempo lo dicono con una nota ("non dipende dal periodo").
- [ ] **Step 5:** **"Chi la vede"**: elenco dei ruoli con `reports.view`, con il titolare sempre incluso; un ruolo senza il permesso non compare. Il cambio finisce nel registro delle attività.
- [ ] **Step 6:** i riquadri si caricano uno per uno (ogni riquadro con il suo `Suspense`), così un report lento non blocca la pagina; un riquadro di una fonte vietata mostra "Non hai accesso a questi dati".
- [ ] **Step 7:** commit `feat(report): dashboard componibili`.

### Task 10: Dashboard pronte

**Files:**
- Create: `src/features/reports/templates.ts`, test unitari che ogni modello passa `validateSpec` con le fonti accese.

- [ ] **Step 1:** quattro dashboard pronte (design §7.3), create con un clic come i modelli delle automazioni:
  - **Vendite:** venduto nel periodo (numero con confronto), vendite per mese (linee), per canale (ciambella), prodotti più venduti (barre orizzontali), vendite per regione (mappa), spesa media per cliente.
  - **Clienti:** clienti nuovi per mese, per origine, per provincia (mappa), per fascia di speso, clienti che tornano, con consenso alle email.
  - **Fedeltà:** iscritti per livello, punti dati e riscattati per mese, premi più riscattati, iscritti nuovi.
  - **Campagne e automazioni:** email inviate per settimana, tasso di apertura e di clic per campagna, vendite generate da campagne e automazioni, iscritti alle liste nel tempo, persone nelle automazioni.
  - (**Trattative** arriva con la tappa 7.)
- [ ] **Step 2:** un modello mostra solo i riquadri delle parti accese e visibili al ruolo; se non resta niente, il modello non si offre.
- [ ] **Step 3:** commit `feat(report): dashboard pronte`.

### Task 11: La pagina iniziale diventa una dashboard

**Files:**
- Modify: `src/app/(app)/inizio/page.tsx`, `src/features/home/stats.ts`.
- Create: `src/features/reports/home.ts` (riquadri speciali "Da fare oggi", i numeri principali e il grafico settimanale attuale, come riquadri fissi).

- [ ] **Step 1:** la pagina iniziale resta com'è per chi non la cambia: gli stessi numeri e lo stesso grafico, ora come riquadri.
- [ ] **Step 2:** "Personalizza" (con `reports.view`): ogni utente aggiunge, toglie, sposta e ridimensiona i suoi riquadri. La pagina iniziale è **personale** [scelta di Claude]: cambiarla non la cambia ai colleghi. "Torna com'era" ripristina quella di partenza.
- [ ] **Step 3:** "Da fare oggi" è sempre il primo riquadro e non si toglie (design §7.3).
- [ ] **Step 4:** chi non ha `reports.view` vede la pagina iniziale di oggi, senza "Personalizza".
- [ ] **Step 5:** commit `feat(inizio): pagina iniziale personalizzabile`.

### Task 12: Export in Excel e come immagine

**Files:**
- Create: `src/app/(app)/report/[id]/excel/route.ts`, `src/components/reports/download-image.ts`.
- Modify: `src/features/export/xlsx.ts` (più fogli, formati per euro e date).

- [ ] **Step 1:** **Excel** (`reports.export`): un foglio con i dati del report (righe complete, fino a 100.000), con euro e date nel formato italiano; per la pivot, la tabella con righe, colonne e totali. Ogni export va nel registro delle attività, come gli altri export.
- [ ] **Step 2:** **immagine** (`reports.export`): il grafico si scarica come PNG, con titolo, periodo e legenda, nel tema chiaro anche se l'utente usa lo scuro [scelta di Claude], perché le immagini di solito finiscono in documenti e presentazioni.
- [ ] **Step 3:** una dashboard intera si esporta in Excel con un foglio per riquadro.
- [ ] **Step 4:** commit `feat(report): export in Excel e come immagine`.

### Task 13: Velocità

**Files:**
- Create: `tests/integration/reports-speed.test.ts` (con i dati di prova di 25.000 contatti e 50.000 ordini, come le prove di velocità degli elenchi).
- Modify: migrazioni con gli indici che servono.

- [ ] **Step 1:** misurare i report delle dashboard pronte sul database locale; quelli sopra 2 secondi si correggono con indici (per esempio `orders(account_id, status, ordered_at)` e l'indice sulla provincia) o riscrivendo la query, mai con dati precalcolati che possono diventare vecchi [scelta di Claude].
- [ ] **Step 2:** test: "vendite per mese e per regione", "clienti per fascia di speso × regione" e "prodotti più venduti" sotto 2 secondi.
- [ ] **Step 3:** commit `perf(report): report sotto 2 secondi`.

### Task 14: Menu, ricerca, ruoli e guida

**Files:**
- Modify: `src/features/accounts/modules.ts` (voce "Report"), `src/components/app-shell/nav-icons.tsx`, ricerca rapida (tipi `report` e `dashboard`), azioni rapide ("Nuovo report", "Nuova dashboard"), editor dei ruoli (spiegazione delle azioni di "Report e dashboard").
- Create: `docs/report.md` (guida per gli utenti, base della guida dell'aiuto IA).

- [ ] **Step 1:** voce "Report" nel menu per chi ha `reports.view`; report e dashboard nella ricerca; azioni rapide.
- [ ] **Step 2:** la guida spiega con esempi: "Quanto ho venduto per mese?", "Da quali province vengono i miei clienti?", "Clienti per fascia di fatturato e regione".
- [ ] **Step 3:** commit `feat(report): menu, ricerca e guida`.

### Task 15: Accessibilità, percorsi completi e chiusura

**Files:**
- Create: `tests/e2e/reports.spec.ts`.
- Modify: spec a11y con le pagine nuove; `PROGETTO.md`, `STATO.md`, roadmap, `CLAUDE.md` (fase attuale).

- [ ] **Step 1:** percorsi completi (e2e):
  1. Il titolare crea "vendite per mese", cambia il grafico da linee a barre e a tabella senza rifare il report, lo salva e lo mette su una dashboard nuova.
  2. Crea la dashboard pronta "Vendite", sposta un riquadro, lo allarga, cambia il periodo della dashboard, ricarica la pagina e trova tutto com'era.
  3. Crea una pivot "clienti per fascia di fatturato × regione" e la scarica in Excel.
  4. Mostra la dashboard al ruolo Marketing: Marketing la apre; Cassa non la vede nell'elenco e il link diretto dà "accesso negato".
  5. Personalizza la pagina iniziale aggiungendo un riquadro; un collega non vede il cambiamento.
  6. Sul telefono: una dashboard si legge in una colonna.
- [ ] **Step 2:** `npx playwright test a11y` a 0 problemi, sulle pagine nuove e nei due temi.
- [ ] **Step 3:** tutte le suite: unitarie, integrazione, e2e, typecheck, lint, build.
- [ ] **Step 4:** revisione finale con il Review Focus; correzioni con test.
- [ ] **Step 5:** aggiorna i documenti di progetto e la scheda per la Regia. Commit `docs: tappa 6 completata`.

---

## Scelte di Claude da controllare

1. **Grafici disegnati in casa** (SVG), senza una libreria: restano coerenti con Studio e con i due temi e sono accessibili, ma ogni tipo di grafico è codice nostro da mantenere.
2. **Mappa dell'Italia con i confini ISTAT** semplificati (gratuiti, con l'obbligo di citare la fonte nella guida). Regioni e province disegnate davvero, non una griglia di quadratini.
3. **La pagina iniziale è personale:** ogni utente la sistema per sé. In alternativa il titolare potrebbe decidere una pagina iniziale uguale per tutti.
4. **I report salvati seguono la visibilità per ruoli**, come le dashboard; il titolare vede sempre tutto.
5. **Niente dati precalcolati:** ogni report legge i dati di quel momento. È sempre aggiornato; se un giorno un'attività avrà molti più dati di 50.000 ordini, servirà una cache.
6. **L'immagine del grafico si scarica sempre nel tema chiaro.**
7. **Limiti tecnici:** 2 livelli di divisione, torte con 8 fette, pivot con 50 colonne, 24 riquadri per dashboard, 50 dashboard per attività.
8. **Chi ha solo "vedere"** può cambiare grafico e periodo di un report per sé, senza salvarlo.

## Rimandato ad altre tappe

- **Trattative e preventivi** come fonti, la dashboard **Trattative** e i loro report: tappa 7.
- **Report chiesti a parole all'IA:** tappa 9. La descrizione strutturata (`ReportSpec`) è già pronta per questo.
- **Invio programmato di un report per email** (per esempio ogni lunedì al titolare): non è nel design. Si può aggiungere dopo l'invio vero delle email.
- **Limiti per piano** (report e dashboard nel Base o solo nel Pro): tappa 8.
