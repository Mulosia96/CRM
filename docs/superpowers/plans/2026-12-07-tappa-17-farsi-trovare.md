# Tappa 17 — Farsi trovare: piano di sviluppo

> **Stato (2026-12-07):** in costruzione sul ramo `claude/project-thread-j7z6yn`. Storia delle scelte: Simone ha prima scelto lo strumento "Trova clienti" (elenchi di attività da contattare), poi, saputo che le email a freddo alle aziende sono vietate (Garante, art. 130 Codice privacy) e non volendo telefonare, ha deciso di **farsi trovare** invece di cercare ([Piano per farsi trovare dai clienti](https://claude.ai/artifact/LZ43YfgvREpMbzwSUtVrQz)). Scelte del 2026-12-07: **1A** lo strumento diventa uno *Studio di mercato* con soli numeri, **2A** l'analisi gratuita del sito si allarga a social e Google e porta i contatti nel CRM, **3** a chi porta un cliente si regala **un mese di CRM e della suite**, **4A** pubblicità e siti di preventivi dopo due mesi. Richiesta di Simone: **automatizzare il più possibile**, ha poco tempo.

**Goal:** i titolari trovano Simone (analisi gratuita, pagine per settore, social, passaparola) e il CRM fa da solo tutto quello che segue: il contatto entra con il consenso e con il risultato dell'analisi, parte il ringraziamento, Simone riceve il compito di preparare la bozza, i post della settimana sono già pronti, il passaparola si conta da solo e il report dice da dove arrivano i clienti.

**Parte sul sito** (repository `Sito-web`, PR #5): analisi con social e scheda Google, report in PDF, modulo "bozza gratis" con il consenso, codice del passaparola e provenienza ricordati per 90 giorni, pagine per settore create da un modello.

**Architecture:** si riusa quello che c'è. Il modulo del sito manda la richiesta a un **modulo del CRM** (tappa 13: `POST /api/forms/<id>/submit`, pubblico, con anti-spam, consenso, etichetta, compito, trattativa, email di ringraziamento e automazione). Nuove tabelle solo dove serve: `market_studies` (Studio di mercato: solo numeri) e `referral_codes`/`referrals` (passaparola). La parte si chiama `growth` in `accounts.modules`, accesa solo dal pannello di Simone (scelta 1A); i permessi riusano le aree esistenti (`sites` per il collegamento, `contacts` per il passaparola, `social` per i post) più il titolare per lo Studio.

## Global Constraints

Valgono tutti quelli delle tappe 1–16. In più:

- **Nessun contatto a freddo.** Il CRM non raccoglie elenchi di attività, nomi, email o telefoni da fonti esterne. Lo Studio di mercato salva solo numeri aggregati per settore e zona.
- **Consenso separato.** La richiesta della bozza è una richiesta precontrattuale (ringraziamento e compito sì); i consigli via email partono solo a chi ha spuntato la casella facoltativa (consenso `email_marketing` registrato con il testo).
- **OpenStreetMap con educazione.** Una ricerca Overpass per volta, nome chiaro nel `User-Agent` senza dati di Simone, attribuzione ODbL in pagina.
- **Il CRM non pubblica da solo sui social**: prepara i post e li programma; all'ora giusta arriva il promemoria (tappa 16).
- **Il regalo non parte da solo**: il CRM lo segnala e Simone lo dà con un clic.

## Task

### Task 1: Collegamento con l'analisi del sito

- Pagina **Farsi trovare** (menu Marketing, solo con la parte `growth`): passo "Collega l'analisi del sito".
- **Prepara il collegamento** (un clic, si può ripetere senza doppioni): campi personalizzati delle persone *Punteggio sito*, *Punteggio social e Google*, *Problemi principali*, *Codice passaparola*, *Provenienza*; etichetta *Richiesta bozza*; modulo *Bozza gratis dall'analisi* (nome, email, telefono, attività e i campi sopra), consenso facoltativo con il testo del sito, compito "Prepara la bozza per {{nome}}" tra 2 giorni al titolare, trattativa se le vendite sono accese, email di ringraziamento, automazione *Consigli dopo l'analisi* (modello nuovo, 4 email in 4 settimane, solo con consenso).
- La pagina mostra i due valori da incollare in Netlify (`CRM_URL`, `CRM_FORM_ID`) e l'ultima richiesta arrivata.
- Sul sito la funzione `/api/richiesta` manda la richiesta al modulo del CRM.

### Task 2: Studio di mercato (scelta 1A)

- Settore (gli stessi dello strumento del sito, più "tag OpenStreetMap libero") e zona (comune, provincia o regione italiana).
- Il worker chiede a OpenStreetMap quante attività ci sono e conta: con sito, solo con social, senza sito né social. Su un campione di al massimo 15 siti fa l'analisi veloce della pagina iniziale (controlli della tappa 15) e salva solo la media e le percentuali (senza https, non adatti al telefono). Gli indirizzi non si salvano.
- Elenco degli studi con confronto tra zone e settori; da uno studio: "Usa nelle pagine del sito" (nome del file per `settori.json`) e "Prepara un post".

### Task 3: Post della settimana in automatico

- Impostazione: canali, giorni e ora; acceso, ogni lunedì dalle 7 il worker prepara 2 post programmati (una volta per settimana, chiave in tabella): un dato dallo Studio di mercato, un consiglio pratico preso dai testi fissi dell'analisi, a rotazione anche "prima e dopo" e l'invito all'analisi gratuita, con il link e `utm_source` del canale.
- Testi fissi scritti da noi (mai dall'IA); Simone li può cambiare prima dell'ora. Rispettano i limiti del piano.

### Task 4: Passaparola (scelta 3)

- Sulla scheda di un cliente: **Codice passaparola** (creato al primo clic) con il link all'analisi `?ref=CODICE` da copiare o mandare.
- Una richiesta con un codice valido collega le due persone; quando la persona consigliata diventa cliente (fase `customer`) il CRM crea il compito "Regala un mese di CRM e della suite a …" e una notifica.
- Elenco **Regali da dare** con "Segna dato". Se chi ha consigliato usa il CRM (stessa email del titolare di un'attività), per Simone c'è "Regala il mese" che aggiunge un mese gratis dal pannello; la suite si aggiunge quando sarà in vendita.

### Task 5: Da dove arrivano i clienti

- Fonte **Richieste dal sito** nei report (provenienza, settimana, punteggi, passaparola, fase raggiunta) e modello pronto "Da dove arrivano i clienti": richieste per canale, quante diventano clienti, tempo medio.

### Task 6: Guida, prove, chiusura

- Guida `docs/guida/farsi-trovare.md` (in `sections.ts` e `next.config.ts`); voce in `docs/da-attivare.md`; Ctrl+K.
- Unit: conteggi di OpenStreetMap, campione, testi dei post e rotazione, codici del passaparola. Integrazione: collegamento ripetibile, richiesta dal sito con e senza consenso, passaparola fino al regalo, post una volta a settimana, RLS. e2e: Farsi trovare, Studio, codice dalla scheda. `a11y` a 0.
- Aggiornare `PROGETTO.md`, `STATO.md`, `CLAUDE.md`; aprire la PR.
