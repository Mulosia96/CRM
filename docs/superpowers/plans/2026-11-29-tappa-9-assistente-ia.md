# Tappa 9 — Assistente IA e lancio del piano Pro: piano di sviluppo

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Stato (2026-11-30):** piano approvato da Simone il 2026-11-30 e **costruito tutto con l’IA finta**, senza spese. Il collegamento vero con Anthropic (Task 13, Step 3) è rimandato a quando Simone decide di pagarlo: guida [`docs/ia.md`](../../ia.md).
>
> **Differenze dal piano:** la chat Aiuto risponde tutta in una volta, non in streaming (serve la risposta strutturata con le fonti e il caso grave); la lettura del biglietto non si collega ancora a un evento.

**Goal:** il piano Pro ha tutto quello che promette. Dentro il CRM c'è un assistente IA che aiuta il titolare e il suo gruppo nel lavoro di tutti i giorni, e una chat "Aiuto" che risponde alle domande sull'uso del CRM per tutti i piani. È l'ultima tappa del design del 2026-11-02 (§8):

1. **Scrivere email** (§5.13.1): bozze di campagne, solleciti per i preventivi, risposte, nel tono dell'attività. La bozza finisce nell'editor.
2. **Sistemare dati in massa** (§5.13.2): un elenco incollato diventa contatti ordinati; campi mancanti, telefoni e indirizzi uniformati, doppioni; la **foto di un biglietto da visita** diventa persona e azienda.
3. **Report a parole** (§5.13.3): "quanto ho venduto a ottobre ai clienti nuovi?" diventa un report del creatore di report, che si può salvare.
4. **Gruppi automatici** (§5.13.4): l'IA propone segmenti utili con il numero di persone e una spiegazione; il titolare sceglie quali salvare.
5. **Aiuto per tutti i piani** (§5.14): la chat risponde con la guida del CRM, non inventa funzioni, non modifica niente, e nei casi gravi apre una segnalazione a Simone.
6. **Crediti IA** (§5.15): ogni uso consuma crediti del piano; quando finiscono il CRM lo dice.

La tappa **si costruisce e si prova tutta senza chiave di Anthropic**, con un'**IA finta** che risponde in modo prevedibile (come il pagamento finto della tappa 8). L'IA vera si accende con una chiave API di Anthropic di Simone (Task 13): costa pochi euro per le prove e si mette in `docs/da-attivare.md`.

**Architecture:** stesse fondamenta delle tappe 1–8:
- Next.js 16, Drizzle, Supabase con RLS;
- servizi `*For(ctx)` dietro server action sottili;
- permessi con `requirePermission` nei servizi, `permissionPolicies` nel database, `guard` nelle pagine;
- limiti con `checkLimit`/`assertRoom` e sola lettura con `account_writable`.

**IA** [scelta di Claude]: un'interfaccia `AiProvider` con due versioni, scelte con `AI_PROVIDER`:
- `anthropic`: l'API Claude con l'SDK ufficiale `@anthropic-ai/sdk`, chiave in `ANTHROPIC_API_KEY` (solo sul server, mai nel browser né nei log);
- `fake`: per lo sviluppo e i test. Risposte fisse per ogni compito, scelte dal testo della richiesta, con gli stessi formati di quella vera.

**L'IA propone, il CRM controlla, l'utente conferma.** L'IA non tocca mai il database. Ogni compito chiede all'IA una **risposta strutturata** (structured outputs dell'API, con uno schema `zod`), il CRM la **convalida** con le stesse regole di chi la scrive a mano (`validateSpec` dei report, i filtri dei segmenti, i controlli dell'import), mostra un'**anteprima** e salva solo dopo il clic, con i permessi dell'utente (`withUserDb`). Così l'IA non può leggere dati di altri account né saltare un permesso, un limite o la sola lettura.

**Tech Stack:** come le tappe 1–8. Nuovo: il pacchetto `@anthropic-ai/sdk`. Ogni chiamata usa il caching del prompt (le istruzioni e il catalogo dei report restano uguali tra le richieste), lo streaming per le risposte lunghe (chat e bozze di email) e il parametro dei modelli di riserva lato server, così un modello momentaneamente non disponibile non blocca l'utente.

**Spec:**
- design principale [`2026-10-17-crm-design.md`](../specs/2026-10-17-crm-design.md): §5.12 (report), §5.13 (assistente IA), §5.14 (assistenza), §5.15 (limiti), §5.17 (privacy);
- design del 2026-11-02 [`2026-11-02-aspetto-ruoli-email-automazioni-report-design.md`](../specs/2026-11-02-aspetto-ruoli-email-automazioni-report-design.md): §7 (descrizione strutturata dei report, scritta apposta per l'IA), §8;
- decisioni di Simone in `PROGETTO.md` §6b (l'IA propone e il titolare conferma; ogni modifica di massa si annulla; solo i dati dell'attività; tetto mensile per piano) e §7 (assistenza: l'IA per le cose tranquille, Simone per quelle gravi).

Decisioni delle tappe precedenti: [roadmap](2026-10-17-roadmap.md) e piani delle tappe [5](2026-11-27-tappa-5-automazioni.md), [6](2026-11-28-tappa-6-report-dashboard.md), [7](2026-11-29-tappa-7-vendite.md) e [8](2026-11-29-tappa-8-abbonamenti.md).

## Global Constraints

Valgono tutti i Global Constraints delle tappe 1–8: colori solo come token; `PageHeader`, `Panel` ed `EmptyState`; permessi in servizi, RLS e pagine; accessibilità a 0 problemi; italiano, euro, ora di Roma. In più:

- **L'IA non manda mai email e non elimina mai dati.** Non esiste nessuna funzione che l'IA possa chiamare per farlo: le risposte dell'IA sono solo proposte da mostrare.
- **Ogni modifica proposta ha un'anteprima** (prima e dopo) e, se tocca più di un record, diventa un'**operazione di massa annullabile per 30 giorni** (`bulk_operations`, tipo `ai_edit`, già previsto dalla tappa 1).
- **Solo i dati dell'account e solo quelli che servono.** All'IA si manda il minimo per il compito: il testo incollato, i contatti scelti, il catalogo dei campi del report, i numeri aggregati per i segmenti. Mai elenchi interi di clienti "per contesto", mai dati di pagamento, mai chiavi.
- **Un compito = permesso della cosa che cambia.** Scrivere una campagna con l'IA richiede il permesso di modificare le campagne, sistemare i contatti quello di modificare i contatti, e così via. Chi non ha il permesso non vede il pulsante.
- **Sola lettura:** in un account in sola lettura l'assistente si apre ma non propone modifiche; la chat Aiuto funziona sempre.
- **Crediti nel piano**, nel jsonb `limits` di `plans` (`aiCredits`), con i limiti personalizzati di Simone sopra quelli del piano. Si contano in `ai_usage` per mese di Roma.
- **Costo vero registrato:** per ogni chiamata si salvano modello, token in entrata, in uscita e dalla cache, e il costo stimato in centesimi. Simone li vede nel pannello. Mai il testo della richiesta o della risposta in `ai_usage`.
- **Testi:** "assistente", "Fatti aiutare", "proposta", "anteprima", "crediti IA", "Aiuto". Mai "prompt", "token", "AI", "LLM" nelle pagine.

## Review Focus

1. **Separazione.** Nessuna richiesta all'IA contiene dati di un altro account, e nessuna risposta dell'IA (anche falsa o costruita apposta) fa leggere o scrivere fuori dall'account o fuori dai permessi dell'utente. → test nei Task 2, 5, 6, 7.
2. **Niente parte e niente si cancella da solo.** Nessun percorso porta da una risposta dell'IA a un'email inviata o a una riga eliminata senza il clic dell'utente. → test nei Task 4 e 5.
3. **Risposte sbagliate.** Una risposta non valida, troncata, rifiutata o fuori dal catalogo si scarta con un messaggio chiaro e non consuma crediti. → test nel Task 2.
4. **Crediti.** Non si aggirano (richieste in parallelo, compito interrotto a metà, cambio di piano a metà mese) e i casi d'errore non li consumano. → test nel Task 3.
5. **Chiave e privacy.** La chiave di Anthropic non arriva mai al browser né nei log; i testi mandati all'IA non si salvano oltre il necessario. → revisione nel Task 14.
6. **Casi gravi.** La chat Aiuto apre la segnalazione nei casi del §5.14 e non prova a risolverli da sola. → test nel Task 10.

---

### Task 1: Fornitore IA, vero e finto

- [x] **Step 1:** `src/features/ai/provider.ts` con `AiProvider`:
  - `structured<T>(task, { system, input, schema, images? })`: risposta convalidata dallo schema `zod`;
  - `stream(task, { system, messages })`: testo a pezzi per la chat e le bozze;
  - ogni risultato porta l'uso (token, cache, modello) per il conteggio dei crediti.
- [x] **Step 2:** versione `anthropic` con l'SDK ufficiale: modello da `AI_MODEL` (vedi Scelte di Claude), caching delle istruzioni fisse, structured outputs, streaming, modelli di riserva lato server, gestione di rifiuto, limite di lunghezza e risposta non valida (errori chiari, nessun nuovo tentativo automatico oltre a quelli dell'SDK).
- [x] **Step 3:** versione `fake` con risposte fisse per ogni compito e casi d'errore richiamabili dai test ("rifiuta", "risposta non valida", "lenta").
- [x] **Step 4:** `AI_PROVIDER` (`fake` in locale e nei test, `anthropic` online se c'è la chiave). Senza chiave online l'assistente si nasconde e la chat Aiuto risponde con la ricerca nella guida della tappa 8.
- [x] **Step 5:** test unitari della versione `fake` e della traduzione degli errori; commit `feat(ia): fornitore IA vero e finto`.

### Task 2: Regole comuni a ogni compito

- [x] **Step 1:** `runAiTask(ctx, task, input)`: controlla permesso, account scrivibile (se il compito propone modifiche), crediti disponibili; chiama il fornitore; convalida; registra l'uso; restituisce la proposta o un errore in parole ("L'assistente non è riuscito a capire la richiesta: prova a dirla in un altro modo").
- [x] **Step 2:** tabella `ai_usage` (account, utente, compito, modello, token, costo stimato, crediti, esito, data) con RLS: il titolare legge quella del suo account, nessun utente scrive.
- [x] **Step 3:** istruzioni fisse per ogni compito in `src/features/ai/prompts/`, in italiano, con le regole del design (non inventare, non mandare, non eliminare) e il tono dell'attività quando serve.
- [x] **Step 4:** test di integrazione: risposta che nomina un altro account o un campo fuori catalogo scartata; rifiuto e risposta troncata non consumano crediti; utente senza permesso respinto prima della chiamata.
- [x] **Step 5:** commit `feat(ia): regole comuni dei compiti`.

### Task 3: Crediti IA nei piani

- [x] **Step 1:** `aiCredits` in `PlanLimits` (Base `0`, Pro `300` al mese; prova Pro `100`) [scelta di Claude, vedi sotto] con migrazione dei piani esistenti; campo nel pannello di Simone (Piani e limiti personalizzati).
- [x] **Step 2:** peso dei compiti in crediti: bozza di email 1, report a parole 1, proposta di gruppi 3, biglietto da visita 1, sistemare dati 1 ogni 50 righe. La chat Aiuto non consuma crediti, ma ha un tetto di 100 domande al mese per account (anche sul Base).
- [x] **Step 3:** `checkLimit(tx, accountId, 'ai_credits')` e prenotazione dei crediti prima della chiamata (con blocco sulla riga, così due richieste insieme non superano il tetto), restituiti se il compito fallisce.
- [x] **Step 4:** pagina Abbonamento: barra "Crediti IA del mese" accanto alle altre; avvisi all'80% e al 100% come per gli altri limiti; a crediti finiti "Hai usato tutti i crediti IA di questo mese. Tornano il 1° dicembre" (e per il titolare come averne di più: chiedere a Simone dal modulo di segnalazione, finché non ci sono pacchetti in vendita).
- [x] **Step 5:** pannello di Simone: crediti usati e costo vero del mese per account, e il totale del mese.
- [x] **Step 6:** test (richieste in parallelo, cambio da Pro a Base a metà mese, mese nuovo) e commit `feat(ia): crediti IA`.

### Task 4: Pannello dell'assistente e tono dell'attività

- [x] **Step 1:** pulsante **Assistente** nella barra in alto (solo Pro, e solo se l'IA è accesa per l'account) che apre un pannello laterale. Il pannello sa in che pagina si trova e propone i compiti di quella pagina ("Scrivi una campagna", "Sistema un elenco", "Chiedi un report", "Proponi dei gruppi").
- [x] **Step 2:** pulsanti **Fatti aiutare** nei punti giusti: editor della campagna e dell'email di un'automazione, preventivo (sollecito), import, nuovo contatto (biglietto da visita), creatore di report, segmenti.
- [x] **Step 3:** **Impostazioni → Assistente IA** (solo titolare): accendere o spegnere l'assistente per l'account; descrivere il tono dell'attività ("Diamo del tu, siamo un B&B familiare, frasi brevi") con tre esempi pronti; crediti del mese.
- [x] **Step 4:** sul Base il pulsante mostra "L'assistente IA è nel piano Pro" con il link all'abbonamento (solo per il titolare), come per le automazioni.
- [x] **Step 5:** test e2e (pannello aperto da tastiera, chiuso con Esc, focus restituito) e commit `feat(ia): pannello dell'assistente`.

### Task 5: Scrivere email

- [x] **Step 1:** dall'editor della campagna: l'utente scrive cosa vuole ("promo di Natale, 10% sui soggiorni di gennaio") e sceglie la lunghezza; l'IA propone oggetto, testo di anteprima e corpo in blocchi dell'editor della tappa 4, nel tono dell'attività. Si vedono due proposte; quella scelta entra nell'editor e si modifica.
- [x] **Step 2:** sollecito di un preventivo (dalla scheda del preventivo): l'IA riceve solo nome del cliente, numero, totale, scadenza e giorni passati; la bozza va nella finestra di invio del preventivo della tappa 7, che resta da confermare.
- [x] **Step 3:** risposta a un contatto (dalla scheda della persona): bozza da copiare o da mandare con l'invio singolo già esistente, sempre dopo il clic dell'utente.
- [x] **Step 4:** i segnaposto del CRM (`{{nome}}`, link di disiscrizione) restano tali: l'IA li riceve come elenco e il CRM controlla che la bozza non ne inventi altri.
- [x] **Step 5:** test (nessuna email in coda dopo una proposta; segnaposto inventati rifiutati) e commit `feat(ia): bozze di email`.

### Task 6: Sistemare dati in massa e biglietti da visita

- [x] **Step 1:** **Sistema un elenco**: si incolla un testo disordinato (fino a 500 righe); l'IA restituisce contatti strutturati (nome, cognome, email, telefono, azienda, città, note). Il risultato entra nell'**anteprima dell'import** della tappa 1, con gli stessi controlli (doppioni, consensi, limite dei contatti) e diventa un'operazione annullabile.
- [x] **Step 2:** **Completa e uniforma** su contatti scelti (fino a 200 alla volta): telefoni in formato internazionale, indirizzi e province con `italy_key`, maiuscole dei nomi, campi ricavabili (provincia dal CAP, azienda dal dominio dell'email). Anteprima prima/dopo riga per riga, con spunte; si salva come operazione `ai_edit` annullabile per 30 giorni.
- [x] **Step 3:** **Trova doppioni**: l'IA guarda solo i gruppi di possibili doppioni che il CRM ha già trovato (nome simile, stesso telefono) e dice quali sembrano la stessa persona e perché; l'unione resta quella della tappa 1, un gruppo alla volta, con conferma.
- [x] **Step 4:** **Biglietto da visita**: foto dal telefono o dal computer (JPEG/PNG, fino a 5 MB), letta dall'IA; si apre il modulo "Nuovo contatto" già compilato, con l'azienda. La foto non si salva [scelta di Claude]. Funziona anche dalla pagina di un evento (fiera), che lega il contatto all'evento.
- [x] **Step 5:** test (operazione annullata torna esattamente com'era; un contatto senza permesso di modifica non cambia; limite dei contatti rispettato) e commit `feat(ia): sistemare dati e biglietti da visita`.

### Task 7: Report a parole

- [x] **Step 1:** nel creatore di report e nel pannello: "Chiedi un report". L'IA riceve la domanda e il **catalogo** dei report (sorgenti, campi, misure, periodi, grafici) visibile all'utente, e restituisce la descrizione strutturata della tappa 6.
- [x] **Step 2:** `validateSpec` la controlla come se fosse scritta a mano; poi `runReport` la esegue con i permessi dell'utente. L'utente vede il grafico e una frase che dice cosa l'IA ha capito ("Vendite di ottobre 2026, solo clienti con il primo ordine a ottobre, per settimana"), e può modificarlo nel creatore o salvarlo.
- [x] **Step 3:** se la domanda non si può fare con il catalogo, l'IA lo dice e propone la cosa più vicina; niente istruzioni libere per il database.
- [x] **Step 4:** test di integrazione: una descrizione costruita apposta con sorgenti o campi non permessi al ruolo viene rifiutata; dieci domande tipo (con l'IA finta) danno il report giusto; commit `feat(ia): report a parole`.

### Task 8: Gruppi proposti in automatico

- [x] **Step 1:** il CRM calcola numeri **aggregati** dell'account (clienti per frequenza, spesa, ultima visita, punti fedeltà, apertura delle email, provincia, etichette) senza nomi né email. L'IA riceve solo questi numeri e il catalogo dei filtri dei segmenti.
- [x] **Step 2:** l'IA propone fino a 6 gruppi, ognuno con nome, spiegazione e filtro strutturato ("A rischio di non tornare: venivano ogni mese, l'ultima visita è di più di 90 giorni fa").
- [x] **Step 3:** il CRM convalida ogni filtro come quelli dei segmenti e conta le persone con i permessi dell'utente. Si mostrano solo i gruppi validi e non vuoti, con il numero; il titolare spunta quelli da salvare come segmenti.
- [x] **Step 4:** test (filtri non validi scartati; nessun nome o email nella richiesta all'IA) e commit `feat(ia): gruppi proposti`.

### Task 9: Aiuto per tutti i piani

- [x] **Step 1:** nel menu **Aiuto** della tappa 8, accanto alla guida e a "Scrivi all'assistenza", la chat **Chiedi all'aiuto**. Per tutti i piani e tutti i ruoli, anche in sola lettura.
- [x] **Step 2:** per ogni domanda il CRM cerca le sezioni utili della guida (`searchGuide`) e le manda all'IA con la pagina in cui si trova l'utente e il suo ruolo. L'IA risponde solo da quelle sezioni, con i link alle sezioni usate; se non trova la risposta lo dice e propone di scrivere all'assistenza.
- [x] **Step 3:** risposte in streaming; conversazione tenuta solo nella pagina (non si salva) fino a una segnalazione.
- [x] **Step 4:** test (risposta con link alla guida; domanda su una funzione che non esiste: "non c'è"; tetto mensile) e commit `feat(assistenza): chat di aiuto`.

### Task 10: Casi gravi e segnalazioni dalla chat

- [x] **Step 1:** a ogni risposta l'IA dice anche se la domanda è un caso grave (dati spariti o sbagliati, impossibile entrare, email partite per errore, pagamenti, privacy, richiesta di una persona).
- [x] **Step 2:** nei casi gravi la chat non prova a risolvere: mostra "Passo la richiesta a Simone, ti risponde una persona entro un giorno lavorativo" e apre il modulo della segnalazione già compilato (gravità, pagina, conversazione), che l'utente conferma con il consenso ai dettagli tecnici della tappa 8.
- [x] **Step 3:** anche senza IA (chiave mancante, crediti di aiuto finiti, errore) il pulsante "Scrivi all'assistenza" è sempre lì.
- [x] **Step 4:** test (le sei categorie con l'IA finta aprono la segnalazione con la conversazione) e commit `feat(assistenza): casi gravi dalla chat`.

### Task 11: Menu, ricerca, permessi e guida

- [x] **Step 1:** azioni rapide "Chiedi all'assistente", "Chiedi un report", "Sistema un elenco", "Leggi un biglietto da visita"; voce Impostazioni → Assistente IA (solo titolare).
- [x] **Step 2:** testi dei ruoli: "Assistente IA: chi può modificare una cosa può farsi aiutare a modificarla".
- [x] **Step 3:** guida: nuova pagina `docs/guida/assistente.md` (cosa fa, cosa non fa, crediti, privacy) in `sections.ts` e `outputFileTracingIncludes`; aggiornate abbonamento e assistenza.
- [x] **Step 4:** registro delle attività dell'account: "Bozza dell'assistente usata", "Modifiche dell'assistente salvate (32 contatti)", "Segmento proposto salvato".
- [x] **Step 5:** commit `feat(ia): menu, ricerca e guida`.

### Task 12: Privacy e documenti legali

- [x] **Step 1:** `docs/legale/sub-responsabili.md`: riga di Anthropic aggiornata (cosa riceve per ogni compito, che i dati dell'API non si usano per addestrare i modelli, conservazione, trasferimento USA con le garanzie). Informativa e accordo sul trattamento: paragrafo sull'assistente, con i segnaposto per Simone.
- [x] **Step 2:** nuova versione dei documenti: i titolari la riaccettano al primo accesso, come previsto dalla tappa 8.
- [x] **Step 3:** il titolare può spegnere l'assistente per l'account (Task 4) e allora nessun dato parte verso Anthropic, tranne le domande della chat Aiuto, che non contengono dati dei clienti.
- [x] **Step 4:** commit `docs(legale): assistente IA`.

### Task 13: Collegamento vero con Anthropic (quando Simone ha la chiave)

- [x] **Step 1:** `docs/ia.md`: come aprire l'account sulla Console di Anthropic, mettere un tetto di spesa mensile, creare la chiave e metterla in `ANTHROPIC_API_KEY` (in locale in `.env.local`, online su Render).
- [x] **Step 2:** script `npm run ai:check`: controlla la chiave con una richiesta minima e dice cosa manca, senza stampare la chiave.
- [ ] *(rimandato: Simone non vuole spese per l’IA finché il CRM non guadagna, 2026-11-30)* **Step 3:** prova con Simone sul CRM online: una bozza di campagna, un elenco incollato, una foto di biglietto da visita, tre report a parole, i gruppi, cinque domande alla chat e un caso grave. Si annota il costo vero di ogni compito e si correggono i pesi dei crediti se serve.
- [x] **Step 4:** aggiorna `docs/da-attivare.md`.

### Task 14: Velocità, accessibilità, percorsi completi e chiusura

- [x] **Step 1:** con l'IA finta: le anteprime di 500 righe e di 200 contatti si mostrano sotto 1 secondo; il calcolo degli aggregati per i gruppi su 25.000 contatti sotto 2 secondi.
- [x] **Step 2:** e2e, sul computer e sul telefono, con l'IA finta:
  1. il titolare descrive il tono, chiede una campagna, sceglie la bozza, la modifica e la manda dal riepilogo come sempre;
  2. incolla un elenco di 30 righe, controlla l'anteprima, importa, poi annulla l'operazione;
  3. legge un biglietto da visita dal telefono e salva il contatto;
  4. chiede un report a parole e lo salva;
  5. salva due dei gruppi proposti;
  6. i crediti finiscono e il CRM lo dice; sul Base l'assistente non c'è ma l'Aiuto sì;
  7. un utente del Base chiede aiuto, poi scrive "ho perso tutti i contatti" e parte la segnalazione.
- [x] **Step 3:** `npx playwright test a11y` a 0 problemi sulle pagine nuove e sul pannello aperto, nei due temi.
- [x] **Step 4:** tutte le suite: unitarie, integrazione, e2e, typecheck, lint, build.
- [x] **Step 5:** revisione finale con il Review Focus; correzioni con test.
- [x] **Step 6:** aggiorna i documenti di progetto e la scheda per la Regia. Commit `docs: tappa 9 completata`.

---

## Scelte di Claude da controllare

1. **Servizio IA: Claude di Anthropic.** Il PROGETTO lo lasciava da decidere. Claude scrive bene in italiano, legge le foto, restituisce risposte strutturate controllabili, e l'API non usa i dati per addestrare i modelli.
2. **Modello: Claude Opus 5.5 per tutti i compiti** (`AI_MODEL`, cambiabile senza toccare il codice). È il modello più capace: una bozza di email costa intorno ai 3–5 centesimi. Se vuoi spendere meno, si possono usare modelli più economici (Sonnet o Haiku), per esempio solo per la chat Aiuto: **dimmi tu** se preferisci risparmiare; senza tua indicazione resto su Opus.
3. **Crediti:** Pro 300 al mese (prova 100), Base 0. Con i pesi del Task 3 un account Pro che li usa tutti costa a Simone circa 10–15 € al mese, dentro la stima del PROGETTO (5–20 €). Si correggono dopo la prova vera (Task 13, Step 3), dal pannello.
4. **Chat Aiuto gratis per tutti i piani** con un tetto di 100 domande al mese per account, perché il design la vuole anche sul Base e costa poco (manda solo le sezioni utili della guida, non tutta).
5. **IA finta per sviluppare e provare**, come il pagamento finto: la tappa si costruisce tutta senza chiave, quella vera si collega dopo (Task 13).
6. **La foto del biglietto da visita non si salva**: si legge, si compila il modulo e si butta.
7. **Gruppi proposti dai numeri aggregati**, senza mandare all'IA nomi o email dei clienti.
8. **Nessun permesso nuovo per l'IA**: chi può modificare una cosa può farsi aiutare a modificarla. Il titolare può spegnere l'assistente per tutto l'account.

## Rimandato ad altre tappe

- **Pacchetti di crediti IA in più** da comprare: quando ci sono clienti Pro veri e si sa quanto usano.
- **Calendario delle occasioni** (PROGETTO §6c: Black Friday, Natale, anniversari) con la bozza di campagna proposta: dopo, usa le bozze di questa tappa.
- **"Chiedi all'IA di fare un'azione"** nella barra delle azioni ("esporta i clienti fedeli in Excel"): dopo, quando l'assistente è provato.
- **Assistente nelle automazioni** (costruire un'automazione a parole): dopo.
