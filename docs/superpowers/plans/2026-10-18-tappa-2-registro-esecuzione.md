# Registro di esecuzione della tappa 2

Copia del ledger di esecuzione (decisioni prese durante lo sviluppo e la revisione finale). Ogni riga `Ruling:` è una scelta fatta da Claude al posto di Simone, con il costo se sbagliata. Le righe `minor (deferred)` sono problemi minori trovati dalla revisione e rimandati.

# SDD ledger — plan: docs/superpowers/plans/2026-10-18-tappa-2-siti-fedelta.md

Spec: docs/superpowers/specs/2026-10-17-crm-design.md (stage 1 conventions: docs/superpowers/plans/2026-10-17-tappa-1-registro-esecuzione.md)
Branch: tappa-2 (from piano-tappa-2, which is main + the plan commit)

## Pre-flight (shared interfaces)
- T1→T2..T10: withSiteDb + TxCtx {accountId, userId|null}; recordConsent/recordTimeline accept TxCtx — consistent.
- T1→T2/T4/T10: each new table needs sitePolicies + grants to crm_site in its own task — consistent (listed per task).
- T2→T5: completeOrderTx/cancelOrderTx are wrapped by *WithPointsTx — consistent.
- T3→T4/T5/T11: LoyaltyProgram, pointsForOrder, birthdayStatus, levelFor — consistent.
- T4→T5/T6/T8: enrollTx, redeemTx, birthdayGiftTx, cardStatus — consistent.
- T5→T6/T8: placeOrderTx — consistent.
- T8→T9: site functions take site {accountId, keyId}. Conflict: T8 text says service ctx "{ accountId, userId: null, role: 'collaborator' }" while Tx functions take TxCtx (no role). Ruling: site functions pass TxCtx {accountId, userId: null}; no role is invented for sites — cost if wrong: none.
- T11: CompileCtx.loyalty must reach every caller of filterWhere/segmentWhere (lists, export, segment counts). Ruling: filterWhere/segmentWhere load the program themselves (getProgram) instead of each caller passing it — cost if wrong: one extra query per filtered list.
- T12→T9: Scrok uses the v1 endpoints exactly as documented in docs/api-siti.md — consistent.
Task 1: Ruling: site role defined in Drizzle as pgRole('crm_site').existing(); role, schema usage and site_account_id() in custom migration 0016; table grants in separate custom migrations per table (0018 for contacts) — cost if wrong: none.
Task 1: Ruling: keyFromHeader requires exactly 'Bearer crm_site_' + 43 base64url chars, so malformed headers never hit the database — cost if wrong: none.
Task 1: Ruling: removed an unused import in tests/integration/final-review.test.ts flagged by lint — cost if wrong: none.
Task 1: complete (commits ee1e9a5..5d2ead4, tests: npx vitest run keys site-keys →    Duration  6.88s (tests 73%, import 23%, transform 3%))
Task 2: Ruling: cancelOrderTx returns 'cancelled' | 'already' | 'refused' | 'not_found' and completeOrderTx 'completed' | 'already' | 'cancelled' | 'not_found' (plan named a 'conflict' result for cancelling a completed order); both lock the order row (for update) — cost if wrong: none.
Task 2: Ruling: formatEuro groups thousands always ('1.234,56 €'), overriding the CLDR Italian minimum of 5 digits, so amounts line up in tables — cost if wrong: none.
Task 2: Ruling: order creation split into prepareOrder (validation and totals) + insertOrderTx(tx, TxCtx, …), reused later by site orders; DB check paid_cents <= total_cents added — cost if wrong: none.
Task 2: Ruling: server actions for orders (createOrder/completeOrder/cancelOrder) are added in Task 5 together with points, as the plan lists them there — cost if wrong: none.
Task 2: complete (commits 5d2ead4..109506e, tests: npx vitest run money orders →    Duration  4.92s (tests 57%, import 38%, transform 5%, worker 1%))
Task 3: Ruling: welcome bonus is added after the weekday multiplier (not multiplied), as in Scrok's morsiEarned; a tiny epsilon avoids float errors in rounding; 'used' also returns days to the next birthday month — cost if wrong: none.
Task 3: complete (commits 109506e..941de00, tests: npx vitest run --project unit rules →    Duration  428ms (import 61%, tests 16%, transform 16%, worker 7%))
Task 4: Ruling: spentCents12m and levels use paid_cents (money actually spent, without free rewards); orders12m counts completed orders only — cost if wrong: levels slightly lower for heavy reward users.
Task 4: Ruling: correcting points (adjustPointsFor) uses the 'manage_settings' permission (owner) and refuses to go below zero; setBirthdayFor passes force automatically for owners — cost if wrong: none.
Task 4: Ruling: site policies and grants for consents (select, insert) and timeline_events (insert) added here, since enrolment from a site records both — cost if wrong: none.
Task 4: Ruling: rewardInput limits costs to 1..100000 points and names to 120 chars — cost if wrong: none.
Task 4: complete (commits 941de00..cca6487, tests: npx vitest run --project integration loyalty →    Duration  7.18s (tests 78%, import 20%, transform 2%))
Task 5: Ruling: added orders.points_welcome (part of points_expected that is the welcome bonus); at completion 'earn' = expected − welcome and 'welcome' is credited only if the person never had one — two pending first orders cannot both give the welcome — cost if wrong: none.
Task 5: Ruling: placeOrderTx runs in a savepoint and rolls back enrolment, birthday, redemption and the order itself when any step is refused (e.g. reward too expensive) — cost if wrong: none.
Task 5: Ruling: a birthday sent with an order only fills a missing one (never changes an existing date); invalid dates are refused before any write — cost if wrong: none.
Task 5: complete (commits cca6487..dfb42fd, tests: npx vitest run --project integration order-points →    Duration  5.98s (tests 72%, import 25%, transform 3%))
Task 6: Ruling: componenti chiamati loyalty-box.tsx / orders-box.tsx (src/components) e order-form.tsx accanto alla pagina /ordini/nuovo invece di loyalty-card/points-history/orders-table — stesso contenuto, un riquadro per file; storico movimenti dentro LoyaltyBox — costo se sbagliato: rinomina.
Task 6: Ruling: test e2e cassa usa getByRole('checkbox', { name: /Acconsente.../ }) invece di getByLabel — con Base UI la <label> avvolgente etichetta anche l'input nascosto (strict mode: 2 elementi); stessa intenzione del test — costo: nessuno.
Task 6: Ruling: modules.test 'navItems hides modules not yet built' ora si aspetta orders e loyalty (moduli costruiti) — conseguenza voluta di BUILT_MODULES — costo: nessuno.
Task 6: Ruling: periodi ordini "Questo mese / Mese scorso / Ultimi 12 mesi" (12 mesi = 12 mesi di calendario incluso il corrente) con confini a mezzanotte di Roma (src/features/orders/periods.ts + test unit) — Review Focus 4 — costo se sbagliato: un mese in più o in meno nel filtro.
Task 6: Ruling: listOrders/getOrder restituiscono anche `customer` (nome persona, email, telefono o azienda) per gli elenchi — costo: nessuno.
Task 6: Ruling: riquadro Ordini sulla scheda azienda senza "Nuovo ordine" (il modulo ordine sceglie solo persone) — costo: l'utente crea l'ordine dalla pagina Ordini.
Task 6: Ruling: export Ordini non presente in ListPage (pulsante disabilitato come da convenzione) — export ordini non previsto in questo task — costo: nessuno.
Task 6: complete (commits dfb42fd..0ce79ee, tests: npx playwright test loyalty →   7 passed (45.6s))
Task 7: Ruling: esempio vivo calcolato con pointsForOrder senza moltiplicatori né benvenuto (il bonus è mostrato a parte) — l'esempio non cambia col giorno in cui si apre la pagina — costo: nessuno.
Task 7: Ruling: il select del regalo di compleanno elenca anche i premi non attivi, marcati "(non attivo)", così un premio già scelto e poi disattivato resta visibile — costo: nessuno.
Task 7: Ruling: sola lettura del collaboratore con <fieldset disabled> e nessun pulsante di salvataggio; il server rifiuta comunque (manage_settings) — costo: nessuno.
Task 7: complete (commits 0ce79ee..65325c4, tests: npx playwright test loyalty-settings →   4 passed (33.8s))
Task 8: Ruling: le funzioni site* prendono il corpo come `unknown` e lo validano con zod (le route di Task 9 passano il JSON così com'è) invece dei tipi SitePerson & … della firma — costo: nessuno, i tipi restano esportati da schemas.ts.
Task 8: Ruling: richieste del sito senza email né telefono rifiutate ('invalid'): una persona senza recapiti non si può ritrovare né deduplicare — costo: un sito deve sempre mandare uno dei due.
Task 8: Ruling: lo stato fedeltà di una persona nota ma non iscritta risponde { enrolled: false } come per una sconosciuta (stessa regola "non rivelare chi è cliente") — costo: nessuno.
Task 8: Ruling: consenso dal sito registrato solo se non c'è già un consenso per quello scopo (né dato né revocato): niente righe doppie, nessuna revoca sovrascritta. L'iscrizione esplicita (siteEnroll / join) registra comunque il consenso fedeltà tramite enrollTx — costo: se si volesse permettere di ri-consentire dal sito dopo una revoca.
Task 8: Ruling: doppio externalId in contemporanea → la seconda transazione fallisce sull'indice unico orders_external_idx e si riprova una volta, trovando l'ordine esistente (created: false) — Review Focus 1 — costo: nessuno.
Task 8: Ruling: contesto dei servizi per i siti = TxCtx { accountId, userId: null } (vedi pre-flight), senza ruolo — costo: nessuno.
Task 8: complete (commits ab4bf92..217c987, tests: sh -c 'npm run test -- rate-limit && npm run test:int -- site-api' →    Duration  9.28s (tests 81%, import 16%, transform 3%))
Task 9: Ruling: withSite passa al gestore anche il corpo già letto e validato in dimensione: handler(site, body); okStatus può essere una funzione dei dati (201/200 per gli ordini) — costo: nessuno.
Task 9: Ruling: 413 risponde con code 'invalid' (la lista dei codici dei Global Constraints non ne ha uno per la dimensione); errori imprevisti → 500 { code: 'internal' } senza dettagli, registrati nel log del server — costo: nessuno.
Task 9: Ruling: il proxy lascia passare /api/v1, /api/forms e /f senza nemmeno leggere la sessione Supabase (niente costo per le chiamate dei siti) — costo: nessuno.
Task 9: Ruling: seed e2e con addSiteKey (stesso formato e hash dell'app) ed enrollContact — costo: nessuno.
Task 9: complete (commits 217c987..d6ddae9, tests: npx playwright test site-api --project=desktop →   7 passed (14.3s))
Task 10: Ruling: submitForm(formId, body) senza IP: il limite 10/minuto per IP e modulo sta nella route (come withSite per le chiavi), così la logica resta testabile senza rete — costo: nessuno.
Task 10: Ruling: un modulo deve chiedere almeno email o telefono (altrimenti nessuno si può ritrovare); con require_consent_email serve anche il testo del consenso — costo: nessuno.
Task 10: Ruling: la casella del consenso compare solo se il modulo ha consent_text; il consenso si registra solo se spuntata e mai sopra una revoca o un consenso già presente (grantFromSite, origine "Modulo: <nome>") — costo: nessuno.
Task 10: Ruling: lo script legge i dati del modulo con withSiteDb dopo aver trovato solo l'account con adminDb (Global Constraint); tutti i testi entrano con textContent (niente innerHTML, niente XSS dai testi del CRM) — costo: nessuno.
Task 10: Ruling: findOrCreatePerson e grantFromSite accettano un'origine (site/form, "Sito"/"Modulo: …") e un site con il solo accountId — costo: nessuno.
Task 10: Ruling: grant e policy crm_site su entity_tags (select, insert) per aggiungere l'etichetta del modulo; forms.tag_id on delete set null — costo: nessuno.
Task 10: Ruling: base URL dello snippet e dell'endpoint = NEXT_PUBLIC_SITE_URL, altrimenti l'origine della richiesta — costo: in produzione NEXT_PUBLIC_SITE_URL deve essere impostata.
Task 10: complete (commits d6ddae9..d6f8bfa, tests: sh -c 'npm run test:int -- forms && npx playwright test form-embed --project=desktop' →   1 passed (18.6s))
Task 11: Ruling: "speso negli ultimi 12 mesi" (filtro e livello) usa paid_cents, come cardStatus e levelFor: i premi in omaggio non contano come spesa — costo: se si volesse il totale lordo.
Task 11: Ruling: orders.total_12m confronta sum(paid_cents)/100.0 con il valore in euro (equivalente a convertire il valore in centesimi) — costo: nessuno.
Task 11: Ruling: loyalty.level è vuoto per chi non è iscritto (is_empty lo trova); conteggi e punti senza "è vuoto" (non sono mai vuoti) e loyalty.enrolled solo con "è" — costo: nessuno.
Task 11: Ruling: FieldSpec.optionLabels per mostrare i nomi dei livelli nel costruttore dei filtri; il catalogo della pagina nasconde i campi ordini/fedeltà se quelle parti sono spente, ma il compilatore li accetta sempre (segmenti già salvati) — costo: nessuno.
Task 11: Ruling: lists/load.ts non passa il programma: lo carica filterWhere/segmentWhere (ruling del pre-flight) — costo: una query in più per lista filtrata.
Task 11: Ruling: unione — se entrambe le persone hanno la tessera resta quella della persona tenuta e i movimenti si sommano lì; la tessera dell'altra resta sulla scheda nel cestino (va via con lei) — costo: un compleanno registrato solo sul doppione non viene copiato.
Task 11: Ruling: test di velocità 25.000/50.000 a ~200 ms in locale; una volta su ~6 esecuzioni ha superato 1 s durante un giro con il resto della suite (picco della macchina) — costo: test instabile su macchine lente.
Task 11: Ruling: aggiunto test home "Vendite di questo mese" con ordini alle 00:30 del 1° e alle 23:30 dell'ultimo giorno del mese prima (fuso Roma) — costo: nessuno.
Task 11: complete (commits d6f8bfa..cb8d0cb, tests: npm run test:int -- behaviour-filters gdpr merge export home →    Duration  29.91s (tests 71%, import 28%, transform 1%))
Task 12: Ruling: aggiunto POST /api/v1/loyalty/birthday (siteSetBirthday, una volta sola, 404 se non iscritto, 409 se già presente) con test e documentazione: il client Scrok setBirthday previsto dal piano non aveva un endpoint — costo: nessuno.
Task 12: Ruling: in modalità CRM server.js non controlla saldo né regalo di compleanno in locale: li controlla il CRM, e se rifiuta l'ordine non parte (il numero d'ordine torna libero) — costo: nessuno.
Task 12: Ruling: righe al CRM senza omaggi (li aggiunge il CRM); prodotti "al banco" a 0 € con "(prezzo al banco)"; ordine di soli omaggi → riga "Ritiro omaggio" a 0 € — costo: il totale nel CRM non comprende i prezzi del banco.
Task 12: Ruling: il sito disegna i premi dopo OrdersAPI.ready() (programma dal CRM, immediato senza CRM); saldo con birthdayState calcolato dal CRM; doubleDay = primo giorno con fattore ≥ 2 — costo: etichetta "mercoledì ×2" resta fissa nel testo.
Task 12: Ruling: SCROK_DATA_DIR per far scrivere i test in una cartella temporanea; core.autocrlf false nel solo repo Scrok — costo: nessuno.
Task 12: Nota: durante la verifica RED il vecchio server.js (senza SCROK_DATA_DIR) ha scritto l'ordine di prova #101 in dati/ordini.json di Scrok; il file era vuoto prima ed è stato riportato allo stato vuoto (numero 100, nessun ordine, nessuna tessera).
Task 12: Ruling: il file per il telefono non è stato rigenerato (resta identico, come chiede il piano) nonostante l'abitudine di CLAUDE.md di Scrok; annotato in CLAUDE.md — costo: nessuno.
Task 12: complete (commits cb8d0cb..94991f1, tests: sh -c 'npm run test:int -- site-api && npx playwright test scrok site-api --project=desktop' →   8 passed (26.5s))
Task 13: Ruling: il backup comprende anche lo schema auth (login) oltre a public e drizzle: senza, le chiavi esterne verso auth.users falliscono al ripristino e i dati non saprebbero più a chi appartengono — costo: il file contiene anche le password cifrate (archivio privato in UE).
Task 13: Ruling: il database di prova di restore-check prepara ciò che Supabase fornisce (schema extensions con pg_trgm) e toglie lo schema public vuoto, così pg_restore deve finire senza errori (codice 0) — costo: altre estensioni future andranno aggiunte qui.
Task 13: Ruling: BACKUP_DB_URL (indirizzo usato dagli strumenti Postgres, es. dentro Docker) e BACKUP_DIR (cartella locale) in aggiunta a DATABASE_URL; gli strumenti leggono/scrivono da stdin/stdout così funzionano uguali in locale, in Docker e su GitHub — costo: nessuno.
Task 13: Ruling: file condiviso scripts/backup-lib.ts (comandi, URL, expiredBackups testata); la pulizia dell'archivio tocca solo file backup-*.dump — costo: nessuno.
Task 13: Ruling: workflow con il segreto BACKUP_DATABASE_URL (non DATABASE_URL) per non confonderlo con quello del server; archivio consigliato Backblaze B2 eu-central — costo: nessuno.
Task 13: Ruling: aggiunte dipendenze tsx (dev) e @aws-sdk/client-s3 — costo: dimensione di node_modules.
Task 13: complete (commits 94991f1..378a523, tests: npm run test:int -- backup →    Duration  9.80s (tests 88%, import 11%, transform 1%))
Task 14: Ruling: il percorso 2 verifica il regalo di compleanno su una cliente con compleanno registrato 60 giorni fa (la cassa non inserisce compleanni: si fa dalla scheda); il percorso 1 parte con la fedeltà spenta via seed — costo: nessuno.
Task 14: Ruling: roadmap aggiornata anche con le cose rimandate dalla tappa 2 (bonus eventi, moduli→campagne, scadenza punti, verifica SMS del numero) — costo: nessuno.
Task 14: complete (commits 378a523..663bd10, tests: npx playwright test critical-paths-2 →   10 passed (1.3m))
Final review: opus fresh reviewer — "With fixes": 0 critical, 5 important, 10 minor.
Final: Ruling: re-graded minor #9 (chunked body fully buffered on the public form endpoint) to Important — unauthenticated memory exhaustion of the single server instance — fixed.
Final: fixed members could write site_keys/loyalty_programs/loyalty_rewards/forms at RLS level — owner-only-rls.test.ts (2 tests) RED→GREEN, migration 0026; suite 196/196 integration.
Final: Ruling: loyalty_ledger INSERT and loyalty_cards UPDATE stay member-writable (the cash desk run by collaborators needs them); mitigation: docs/messa-online.md now says to disable the Supabase Data API (the app does not use it) — cost if wrong: a collaborator with the Data API on could forge points.
Final: fixed form message never shown — form-embed.spec.ts extended (message visible on person page) RED→GREEN, desktop+mobile.
Final: fixed X-Forwarded-For spoofing of the form rate limit + per-form cap 60/min — form-limits.test.ts (3 tests) RED→GREEN.
Final: fixed status endpoint over-sharing (birthday date, spending, order count) — site-api.test.ts "status shares only…" RED→GREEN; docs/api-siti.md gains "Riconoscere la persona" and corrected claims; Scrok adapted (fe4f087).
Final: fixed backup dropping privileges / broken disaster procedure — backup.test.ts expects "Permessi ripristinati" RED→GREEN; dump keeps ACLs, restore-check verifies ledger/consents append-only and crm_site grants, tolerates only Supabase default-privilege errors; docs/backup.md restore steps rewritten (role first, data with permissions, auth data-only, pg_cron).
Final: fixed body read — http-body.test.ts endless chunked body → 413 RED (hung)→GREEN.
Final: suite after fix pass: typecheck+lint OK, unit 148/148, integration 196/196, e2e 57 passed (5 skipped by design), build OK.
Final: minor (deferred): two orders of the same person completing at the same moment can both get the welcome bonus (lockCard before hasWelcome).
Final: minor (deferred): undoing a merge after a redemption can leave a negative balance on the kept person.
Final: minor (deferred): very large orders (100 lines × 999 × 1.000.000 cents) overflow int32 → 500 instead of 400.
Final: minor (deferred): the public form can attach an email (and email consent) to an existing customer found by phone — no double opt-in; decide before campaigns (stage 3).
Final: minor (deferred): createOrder server action does not strip externalId/siteKeyId at runtime.
Final: minor (deferred): cash-desk "new customer" creates contact and card in two transactions; contact source is 'manual'.
Final: minor (deferred): phone in GET /loyalty/status query string; failed auth not rate-limited; DB error in authenticateSiteKey escapes withSite's JSON 500.
Final: minor (deferred): restore-check compares counts with the live database, so on a busy production it reports differences.
Final: minor (deferred): 25.000/50.000 filter speed test can exceed 1 s on a loaded machine.
Final: Ruling: declined — identity on sites is phone only: spec puts recognition on the site; now documented in docs/api-siti.md; SMS verification in roadmap — cost: until a site verifies, points can be spent by whoever knows the number.
Final: Ruling: declined — Data API hardening of stage-1 tables: covered by disabling the Data API (docs) — cost: if left on, stage-1 member-writable tables stay writable directly (members only).
Final: Ruling: declined — revoking loyalty_profiling consent does not close the card: needs Simone's decision; added to open questions — cost: points keep accruing after revocation.
Final: Ruling: declined — turning off the loyalty/orders part does not disable the site API or pages: menu-only by design; stays — cost: a site with a valid key keeps working.
Final: Ruling: declined — completed orders cannot be cancelled (returns): plan rule — cost: refunds need a manual points correction.
Final: Ruling: declined — sites may send any orderedAt: trusted by key — cost: a site can backdate to a multiplier day.
Final: Ruling: declined — points never expire: deferred by plan.
Final: Ruling: declined — Scrok demo shows all orders and balances by phone: pre-existing demo behaviour, marked DEMO.
Final: Ruling: declined — points told at order time may differ when another order gets the welcome first: cosmetic.
