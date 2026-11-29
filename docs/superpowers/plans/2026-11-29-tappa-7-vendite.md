# Tappa 7 — Vendite: piano di sviluppo

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** chi vende ad aziende o lavora su commessa (un artigiano, uno studio, una piccola impresa) segue ogni vendita dal primo contatto al "sì", senza dimenticarne nessuna. Si coprono le quattro parti del design principale (§5.11) e quello che il design del 2026-11-02 (§8, riga "7. Vendite") aggiunge:

1. **Trattative a colonne** (kanban) con percorsi e fasi modificabili.
2. **Catalogo** di prodotti e servizi con prezzo, IVA e unità di misura.
3. **Preventivi** con righe, sconti, IVA e totali, numerazione per anno, **PDF** con logo e dati dell'attività, invio per email dal CRM, stati.
4. **Promemoria** con data, collegati a persone, aziende o trattative, in "Da fare oggi" e in un avviso per email al mattino.
5. **Report e dashboard:** trattative e preventivi diventano fonti dei report, con la dashboard pronta **Trattative**.
6. **Automazioni:** si accendono i due punti di partenza già previsti nella tappa 5, "preventivo senza risposta da N giorni" e "trattativa ferma in una fase da N giorni".

La tappa **non richiede il dominio, Amazon SES né il CRM online**: si sviluppa e si prova in locale. L'invio vero di un preventivo a un cliente arriva con la fase B, come per le campagne; fino ad allora le email partono solo verso gli indirizzi di `EMAIL_TEST_ALLOWLIST` e in locale finiscono in Mailpit.

**Architecture:** stesse fondamenta delle tappe 1–6:
- Next.js 16, Drizzle, Supabase con RLS;
- servizi `*For(ctx)` dietro server action sottili;
- permessi con `requirePermission` nei servizi, `permissionPolicies` nel database, `guard` nelle pagine.

La parte `sales` esiste già tra le parti attivabili (`Modules.sales`, voce di menu "Trattative") ma non in `BUILT_MODULES`: questa tappa la costruisce e la aggiunge. È accesa di base per chi vende ad aziende (`sellsTo` diverso da `people`).

**Soldi:** come gli ordini, in centesimi e **IVA esclusa** nei prezzi del catalogo e nelle righe; il preventivo mostra imponibile, IVA per aliquota e totale. Il valore di una trattativa è IVA esclusa.

**PDF** [scelta di Claude]: generato sul server con `@react-pdf/renderer` (componenti React, nessun browser da far girare sul server). Il PDF si ricrea sempre dalla fotografia del preventivo salvata quando lo si invia, così un preventivo inviato non cambia anche se poi cambiano il catalogo o i dati dell'attività.

**Tech Stack:** come le tappe 1–6. Già presenti e riusati: `@dnd-kit` (colonne del kanban), `exceljs` (export), il motore delle automazioni e la coda `email_messages`. Nuovo: `@react-pdf/renderer` e un carattere libero (Inter, licenza OFL) incluso nel repository per il PDF.

**Spec:**
- design principale [`2026-10-17-crm-design.md`](../specs/2026-10-17-crm-design.md): §5.11 (vendite), §5.2 (cronologia), §5.3 (ricerca), §5.12 (pannello iniziale);
- design del 2026-11-02 [`2026-11-02-aspetto-ruoli-email-automazioni-report-design.md`](../specs/2026-11-02-aspetto-ruoli-email-automazioni-report-design.md): §4 (permessi), §6.2 (punti di partenza per le piccole imprese), §7 (fonti dei report e dashboard Trattative), §8.

Decisioni delle tappe precedenti: registri delle [tappe 1–4](2026-10-17-roadmap.md), piani della [tappa 5](2026-11-27-tappa-5-automazioni.md) (i trigger `quote_no_reply` e `deal_stuck` sono già nello schema, rifiutati finché la parte non c'è) e della [tappa 6](2026-11-28-tappa-6-report-dashboard.md) (`ReportSpec`, cataloghi dei campi, dashboard pronte).

## Global Constraints

Valgono tutti i Global Constraints delle tappe 1–6: colori solo come token; `PageHeader`, `Panel` ed `EmptyState`; permessi in servizi, RLS e pagine; accessibilità a 0 problemi; italiano, euro, ora di Roma. In più:

- **Permessi**: una parte nuova `sales` ("Trattative e preventivi") in `AREAS`, in `permissionPolicies` e nelle pagine, con le azioni:
  - `view`: vede trattative, preventivi e catalogo;
  - `edit`: crea e modifica trattative, preventivi e catalogo, sposta le trattative tra le fasi;
  - `delete`: cancella trattative e preventivi in bozza (un preventivo inviato non si cancella: si annulla);
  - `export`: Excel di trattative e preventivi;
  - `send`: invia un preventivo al cliente.
  - Ruoli pronti: Titolare e Responsabile tutto; Collaboratore view, edit e send; Solo lettura view; Cassa e Marketing niente.
  - **Percorsi e fasi** si modificano con `settings.edit`, come gli altri elenchi dell'attività.
- **Promemoria** [scelta di Claude]: sono di chi li crea, o della persona a cui sono assegnati. Li vede chi può vedere la cosa a cui sono collegati (`contacts.view` per persone e aziende, `sales.view` per le trattative). Il titolare li vede tutti.
- **Numerazione dei preventivi**: per anno e senza buchi tra quelli inviati, `2027-001`, `2027-002`… Il numero si assegna al primo invio o al primo PDF "definitivo", non alla bozza, con un contatore per attività bloccato nella transazione.
- **Limiti tecnici** [scelta di Claude]:
  - 10 percorsi per attività, 12 fasi per percorso;
  - 200 righe per preventivo;
  - sul kanban 200 trattative per colonna (oltre: "e altre N", con l'elenco completo nella vista a tabella).
- **Velocità:** il kanban con **2.000 trattative aperte** e l'elenco dei preventivi si aprono in meno di **1 secondo** sul database locale.
- **Testi:** "trattativa", "percorso di vendita", "fase", "preventivo", "riga", "catalogo", "promemoria". Mai "deal", "pipeline", "lead", "quote".

## Review Focus

1. **Conti giusti.** Totali di riga, sconti per riga e sul totale, IVA per aliquota (22, 10, 5, 4, esente con la sua dicitura), arrotondamento al centesimo riga per riga e totale uguale alla somma: sempre gli stessi numeri nella pagina, nel PDF e nell'Excel. → test unitari nel Task 4.
2. **Un preventivo inviato non cambia.** Dopo l'invio la fotografia è fissa: cambiare il catalogo, il logo o l'indirizzo dell'attività non cambia il PDF già inviato. Correggere vuol dire fare una nuova versione. → test nel Task 5.
3. **Numeri senza buchi e senza doppioni**, anche con due invii nello stesso istante. → test di integrazione nel Task 5.
4. **Separazione e permessi.** Trattative, preventivi, catalogo e promemoria separati per account; un ruolo senza `sales.view` non legge niente né dal server né dal database; senza `sales.send` non invia; i promemoria di un collega non si vedono se non si vede la cosa collegata. → test nei Task 1, 3 e 7.
5. **Email.** Il preventivo parte solo a chi ha un indirizzo, anche senza consenso marketing (è una email di servizio chiesta dal cliente) ma mai a chi è bloccato; fino alla fase B solo agli indirizzi di prova. → test nel Task 6.
6. **Tempo.** "Da fare oggi" e l'avviso del mattino usano il giorno di Roma; un preventivo scade a fine giornata di Roma del giorno di validità; "ferma da N giorni" conta dall'ultimo cambio di fase. → test nei Task 7, 8 e 10.

---

### Task 1: Tabelle, permessi e separazione

**Files:**
- Create: `src/db/schema/sales.ts`:
  - `sales_pipelines` (id, account_id, name, position, archived_at);
  - `sales_stages` (id, account_id, pipeline_id, name, position, kind `open` | `won` | `lost`, probability 0–100 facoltativa);
  - `deals` (id, account_id, pipeline_id, stage_id, title, value_cents, expected_close_on date, owner_user_id, contact_id, company_id, lost_reason, stage_changed_at, won_at, lost_at, custom jsonb, timestamps, deleted_at);
  - `catalog_items` (id, account_id, name, description, unit_price_cents, vat_rate `22` | `10` | `5` | `4` | `0`, vat_exemption_note, unit, archived_at);
  - `quotes` (id, account_id, deal_id, contact_id, company_id, number, year, version, status `draft` | `sent` | `accepted` | `rejected` | `expired` | `cancelled`, valid_until date, notes, terms, discount_percent, snapshot jsonb, sent_at, answered_at, timestamps, deleted_at);
  - `quote_lines` (id, account_id, quote_id, position, catalog_item_id, name, description, quantity numeric(12,3), unit, unit_price_cents, discount_percent, vat_rate);
  - `quote_counters` (account_id, year, last_number);
  - `reminders` (id, account_id, title, due_on date, due_at facoltativo, assigned_user_id, created_by, contact_id, company_id, deal_id, done_at, timestamps).
- Migrazione generata con `npm run db:generate`; migrazione SQL per le policy dei promemoria e per creare il percorso iniziale "Vendite" (Nuovo contatto → Preventivo inviato → In trattativa → Vinta / Persa) alle attività esistenti e a quelle nuove.
- Modify:
  - `src/features/members/permissions.ts` (area `sales`, `ALLOWED`, `PRESETS`) e i suoi test;
  - `src/db/schema/index.ts`;
  - `src/features/accounts/modules.ts` (`sales` in `BUILT_MODULES`);
  - `src/db/schema/custom-fields.ts` (campi personalizzati delle trattative: il tipo `deal` esiste già).
- Test: `tests/integration/sales-tables.test.ts`.

- [ ] **Step 1:** tabelle con `account_id` e RLS con `permissionPolicies('sales')`; per i promemoria la regola del Global Constraint.
- [ ] **Step 2:** test di separazione e permessi del Review Focus 4.
- [ ] **Step 3:** voci del registro delle attività: `deal_created`, `deal_stage_changed`, `deal_won`, `deal_lost`, `deal_deleted`, `quote_sent`, `quote_answered`, `quote_cancelled`, `catalog_changed`, `pipeline_changed`.
- [ ] **Step 4:** commit `feat(vendite): tabelle, permessi e separazione`.

### Task 2: Percorsi e fasi nelle impostazioni

**Files:**
- Create: `src/features/sales/pipelines.ts`, `src/app/(app)/impostazioni/vendite/page.tsx` e componenti.
- Test: `tests/integration/sales-pipelines.test.ts`.

- [ ] **Step 1:** crea, rinomina, riordina e archivia percorsi e fasi; ogni percorso ha sempre almeno una fase aperta, una "Vinta" e una "Persa".
- [ ] **Step 2:** cancellare una fase con trattative dentro chiede dove spostarle; archiviare un percorso lo toglie dal kanban ma tiene le trattative nei report.
- [ ] **Step 3:** commit `feat(vendite): percorsi e fasi`.

### Task 3: Trattative a colonne

**Files:**
- Create:
  - `src/features/sales/deals.ts` (create, update, move, win, lose, reopen, delete, list per kanban e per tabella);
  - `src/app/(app)/trattative/page.tsx` (kanban e tabella), `src/app/(app)/trattative/[id]/page.tsx` (scheda);
  - `src/components/sales/deal-board.tsx`, `deal-card.tsx`, `deal-form.tsx`, `lost-reason-dialog.tsx`.
- Test: `tests/integration/sales-deals.test.ts`.

- [ ] **Step 1:** kanban di un percorso, con una colonna per fase, il totale e il numero di trattative in cima a ogni colonna, filtri per responsabile, data prevista e etichette.
- [ ] **Step 2:** spostamento trascinando (`@dnd-kit`) e, per la tastiera e il telefono, "Sposta in…" dal menu della scheda. Lo spostamento in "Persa" chiede il motivo (elenco modificabile più testo libero).
- [ ] **Step 3:** vista a tabella con gli stessi filtri, ordinabile ed esportabile in Excel con `sales.export`.
- [ ] **Step 4:** scheda della trattativa: dati, persona e azienda collegate, preventivi, promemoria, cronologia (cambi di fase, preventivi, note). Le stesse voci compaiono nella cronologia della persona e dell'azienda.
- [ ] **Step 5:** sul telefono il kanban diventa una colonna alla volta con le schede delle fasi in alto.
- [ ] **Step 6:** test: spostamento, vinta e persa con data e motivo, riapertura, `stage_changed_at` aggiornato solo al cambio di fase, permessi.
- [ ] **Step 7:** commit `feat(vendite): trattative a colonne`.

### Task 4: Catalogo e conti del preventivo

**Files:**
- Create: `src/features/sales/catalog.ts`, `src/features/sales/totals.ts` (funzione pura), `src/features/sales/totals.test.ts`, `src/app/(app)/trattative/catalogo/page.tsx`.

- [ ] **Step 1:** catalogo con nome, descrizione, prezzo IVA esclusa, aliquota, unità (pezzo, ora, giorno, metro, metro quadro, kg, a corpo, o scritta a mano); import da Excel con le stesse regole degli altri import.
- [ ] **Step 2:** `quoteTotals(lines, discountPercent)`: totale di riga = quantità × prezzo − sconto di riga, arrotondato al centesimo; sconto sul totale ripartito sulle aliquote; imponibile e IVA per aliquota; totale. Le righe esenti mostrano la loro dicitura (per esempio "Esente art. 10 DPR 633/72").
- [ ] **Step 3:** test unitari del Review Focus 1, compresi quantità con decimali (1,5 ore), sconto del 100%, righe a prezzo zero e un preventivo da 200 righe.
- [ ] **Step 4:** commit `feat(vendite): catalogo e conti del preventivo`.

### Task 5: Preventivi e PDF

**Files:**
- Create:
  - `src/features/sales/quotes.ts` (bozza, righe, nuova versione, annulla, segna accettato o rifiutato, scadenza);
  - `src/features/sales/quote-pdf.tsx` (documento `@react-pdf/renderer`), `src/app/(app)/trattative/preventivi/[id]/pdf/route.ts`;
  - `src/app/(app)/trattative/preventivi/page.tsx` (elenco), `src/app/(app)/trattative/preventivi/[id]/page.tsx` (editor);
  - `src/app/(app)/impostazioni/attivita/page.tsx`: **dati dell'attività** per i documenti (ragione sociale, indirizzo, partita IVA, codice fiscale, telefono, email, IBAN facoltativo, logo), con una migrazione per le colonne nuove.
- Test: `tests/integration/sales-quotes.test.ts`.

- [ ] **Step 1:** editor del preventivo: righe dal catalogo o libere, trascinabili, con anteprima dei totali; validità (30 giorni di base), note e condizioni (testo di base nelle impostazioni).
- [ ] **Step 2:** PDF A4 con logo, dati dell'attività e del cliente, numero e data, righe, riepilogo IVA, totale, validità, condizioni e numero di pagina. "BOZZA" in filigrana finché non ha un numero.
- [ ] **Step 3:** all'invio (o con "Crea il PDF definitivo") si assegnano numero e anno con il contatore bloccato (`select … for update`) e si salva la fotografia: righe, totali, dati dell'attività e del cliente, logo.
- [ ] **Step 4:** correggere un preventivo inviato crea la **versione 2** con lo stesso numero (`2027-004 v2`); la precedente resta leggibile e diventa "Sostituito".
- [ ] **Step 5:** stati: accettato o rifiutato a mano; scaduto da solo il giorno dopo la validità (lavoro periodico del worker); con "accettato" la trattativa collegata può passare a "Vinta" (domanda con un clic, non da sola).
- [ ] **Step 6:** test dei Review Focus 2 e 3: due invii contemporanei non prendono lo stesso numero, il numero riparte da 1 a gennaio, la fotografia non cambia.
- [ ] **Step 7:** commit `feat(vendite): preventivi e PDF`.

### Task 6: Invio del preventivo per email

**Files:**
- Modify:
  - `src/features/email/queue.ts` e `src/db/schema/email.ts` (tipo di email `quote`, allegato creato al momento dell'invio dalla fotografia);
  - il trasporto SMTP e quello di Amazon SES (allegato in formato MIME).
- Create: `src/components/sales/send-quote-dialog.tsx`.
- Test: `tests/integration/sales-quote-email.test.ts`, e2e con Mailpit.

- [ ] **Step 1:** "Invia al cliente" apre un'email già scritta (oggetto "Preventivo 2027-004 – <attività>", testo modificabile, risposta all'indirizzo dell'attività) con il PDF allegato.
- [ ] **Step 2:** è un'email di servizio: niente fascia oraria e niente limite delle campagne, nessun consenso marketing richiesto, ma mai a un indirizzo bloccato o in `email_suppressions`; fino alla fase B solo agli indirizzi di `EMAIL_TEST_ALLOWLIST`.
- [ ] **Step 3:** aperture registrate come per le email singole; nella cronologia "Preventivo 2027-004 inviato a …" e "aperto".
- [ ] **Step 4:** test del Review Focus 5.
- [ ] **Step 5:** commit `feat(vendite): invio del preventivo`.

### Task 7: Promemoria e "Da fare oggi"

**Files:**
- Create: `src/features/sales/reminders.ts`, `src/components/sales/reminder-form.tsx`, `src/app/(app)/promemoria/page.tsx`.
- Modify: `src/features/home/stats.ts` e `src/components/dashboard/home-blocks.tsx` ("Da fare oggi").
- Test: `tests/integration/reminders.test.ts`.

- [ ] **Step 1:** "Aggiungi un promemoria" dalla scheda di una persona, di un'azienda o di una trattativa, e dalla pagina Promemoria: titolo, giorno (con scelte rapide "domani", "fra una settimana"), ora facoltativa, a chi è assegnato.
- [ ] **Step 2:** "Da fare oggi" mostra i promemoria di oggi e quelli scaduti, in cima, con "Fatto" e "Sposta a domani".
- [ ] **Step 3:** test: giorno di Roma, scaduti, visibilità del Global Constraint, fatto e rimandato.
- [ ] **Step 4:** commit `feat(vendite): promemoria`.

### Task 8: Avviso del mattino

**Files:**
- Create: `src/features/sales/morning.ts` (lavoro del worker), modello dell'email di sistema.
- Modify: preferenze dell'utente (`user_preferences`: avviso acceso o spento, ora).

- [ ] **Step 1:** alle 8 di Roma ogni utente con promemoria per oggi o scaduti riceve una email breve con l'elenco e i link. Nessuna email se non c'è niente da fare.
- [ ] **Step 2:** si spegne dal profilo; una sola email al giorno anche se il worker riparte.
- [ ] **Step 3:** test con l'orologio finto, compreso il cambio d'ora.
- [ ] **Step 4:** commit `feat(vendite): avviso del mattino`.

### Task 9: Report e dashboard Trattative

**Files:**
- Modify: `src/features/reports/catalog.ts`, `spec.ts`, `compile.ts`, `templates.ts`, `docs/report.md`.
- Test: `tests/integration/reports-sales.test.ts`.

- [ ] **Step 1:** due fonti nuove, visibili con `sales.view`:
  - **Trattative:** percorso, fase, responsabile, valore, data prevista, data di creazione, vinta o persa con data e motivo, persona e azienda (provincia, regione, settore, fatturato);
  - **Preventivi:** stato, numero, data di invio, totale imponibile, totale con IVA, giorni per la risposta, righe (prodotto, quantità, importo).
- [ ] **Step 2:** misure pronte: "valore aperto", "valore pesato" (valore × probabilità della fase), "tasso di vittoria", "tempo medio per chiudere", "preventivi accettati".
- [ ] **Step 3:** dashboard pronta **Trattative**: valore aperto per fase, vinte nel tempo, tasso di vittoria per responsabile, motivi di perdita, preventivi per stato.
- [ ] **Step 4:** pagina iniziale: "Trattative aperte e loro valore" tra i numeri principali per chi ha `sales.view`.
- [ ] **Step 5:** commit `feat(vendite): report e dashboard Trattative`.

### Task 10: Automazioni per le vendite

**Files:**
- Modify: `src/features/automations/schema.ts`, `service.ts`, il motore dei trigger, `templates.ts`.
- Test: `tests/integration/automations-sales.test.ts`.

- [ ] **Step 1:** `quote_no_reply`: un preventivo inviato da N giorni ancora senza risposta fa entrare la persona collegata (una volta per versione).
- [ ] **Step 2:** `deal_stuck`: una trattativa aperta ferma nella stessa fase da N giorni fa entrare la persona collegata (una volta per fase).
- [ ] **Step 3:** passo nuovo **"Crea un promemoria"** (titolo, fra quanti giorni, a chi), usato dal modello pronto "Promemoria per un preventivo senza risposta" al posto del solo avviso.
- [ ] **Step 4:** il modello pronto si vede solo con la parte accesa; test su entrata, uscita quando arriva la risposta, e permessi.
- [ ] **Step 5:** commit `feat(vendite): automazioni per le vendite`.

### Task 11: Menu, ricerca, ruoli e guida

- [ ] **Step 1:** voce "Trattative" nel menu, con le sottopagine Preventivi, Catalogo, Promemoria; ricerca di trattative e preventivi (per titolo, numero, cliente); azioni rapide "Nuova trattativa", "Nuovo preventivo", "Nuovo promemoria".
- [ ] **Step 2:** editor dei ruoli con la riga "Trattative e preventivi" e una frase che spiega `send`.
- [ ] **Step 3:** guida utenti `docs/vendite.md` (base delle risposte dell'aiuto IA della tappa 9).
- [ ] **Step 4:** commit `feat(vendite): menu, ricerca e guida`.

### Task 12: Velocità, accessibilità, percorsi completi e chiusura

- [ ] **Step 1:** test di velocità con 2.000 trattative aperte e 5.000 preventivi: kanban ed elenchi sotto 1 secondo.
- [ ] **Step 2:** e2e, sul computer e sul telefono:
  1. un artigiano crea una trattativa per una persona, prepara un preventivo dal catalogo e lo invia: arriva in Mailpit con il PDF;
  2. lo segna accettato, la trattativa passa a "Vinta" e compare nel report;
  3. una trattativa persa chiede il motivo;
  4. un promemoria creato ieri compare in "Da fare oggi" e nell'avviso del mattino;
  5. un ruolo senza "Inviare" prepara il preventivo e non vede il pulsante di invio.
- [ ] **Step 3:** `npx playwright test a11y` a 0 problemi sulle pagine nuove, nei due temi; il kanban si usa tutto dalla tastiera.
- [ ] **Step 4:** tutte le suite: unitarie, integrazione, e2e, typecheck, lint, build.
- [ ] **Step 5:** revisione finale con il Review Focus; correzioni con test.
- [ ] **Step 6:** aggiorna i documenti di progetto e la scheda per la Regia. Commit `docs: tappa 7 completata`.

---

## Scelte di Claude da controllare

1. **Una sola parte di permessi "Trattative e preventivi"** con l'azione "Inviare" per i preventivi, invece di parti separate per trattative, preventivi e catalogo. Percorsi e fasi si cambiano con le Impostazioni.
2. **PDF fatto sul server con `@react-pdf/renderer`**, senza un browser: più leggero da tenere online. L'aspetto è semplice e pulito, non personalizzabile oltre logo e colore.
3. **Numero assegnato all'invio**, non alla bozza: così i preventivi inviati non hanno buchi. Una correzione è una nuova versione con lo stesso numero.
4. **Preventivo come email di servizio**: parte anche a chi non ha dato il consenso marketing, perché l'ha chiesto il cliente; mai a chi è bloccato.
5. **Niente ordine automatico** quando una trattativa è vinta: le vendite delle trattative si vedono nei loro report; un pulsante "Crea un ordine dal preventivo" si può aggiungere dopo.
6. **Promemoria visibili a chi vede la cosa collegata**, oltre a chi li crea e a chi sono assegnati.
7. **Avviso del mattino acceso per tutti alle 8**, che ognuno spegne dal profilo; nessuna email nei giorni senza promemoria.
8. **Limiti tecnici:** 10 percorsi, 12 fasi per percorso, 200 righe per preventivo, 200 trattative per colonna sullo schermo.

## Rimandato ad altre tappe

- **Accettazione online del preventivo** con un link e la firma: nel design è nella fase 2; ha bisogno del CRM online.
- **Fatture** e collegamento a un programma di fatturazione elettronica: non è nel design.
- **Solleciti dei preventivi scritti dall'IA:** tappa 9.
- **Limiti per piano** (trattative e preventivi nel Base o solo nel Pro): tappa 8.
