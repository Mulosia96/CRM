# Tappa 17 — Trova clienti: piano di sviluppo

> **Stato (2026-12-07):** piano scritto, da costruire. Proposta: [Tappa 17 — Trova clienti](https://claude.ai/artifact/Bj2EaLGkBNaQtYXxhFRqa9). Scelte di Simone il 2026-12-07: **1A, 2B, 3A, 4B, 6A, 7A, 8B**; in più: tutta l'Italia, anche la presenza sui social e su Google, e le email delle attività. **Scelta 5 (primo contatto) in attesa:** Simone ha chiesto 5C (soprattutto email); Claude ha segnalato il divieto del Garante e ha chiesto come procedere (vedi "Scelta 5" sotto). Il Task 6 si costruisce secondo quella risposta.

**Goal:** dal CRM Simone trova in tutta Italia attività che hanno bisogno di un sito, di un CRM o di aiuto con i social; vede per ognuna cosa manca (sito, social, scheda Google), sceglie quelle da seguire, le contatta e segna com'è andata. Il CRM non manda mai niente da solo.

**Cosa c'è già oggi** (e non si rifà da capo):
- nel repository `Sito-web`: lo strumento da terminale `strumenti/prospezione/` (ricerca su OpenStreetMap per settore e comune, elenco dei settori con i filtri OSM, riconoscimento dei siti "solo social", doppioni, priorità, CSV da importare);
- nel CRM: aziende con fasi del lead ed etichette, import, attività e promemoria, analisi SEO completa con worker, download sicuro e PDF (tappa 15), report con fonti e modelli pronti, `italy.ts` con province e regioni, pannello di Simone `/pannello`, parti accendibili (`accounts.modules`).

**Architecture:** stesse fondamenta delle tappe 1–16. Tabelle nuove `prospect_searches` (una ricerca: settore, zona, fonti, stato, quante trovate) e `prospects` (un'attività trovata: nome, settore, indirizzo, comune, provincia, coordinate, telefono pubblico, sito, profili social, dati della scheda Google, `osm_id`/`place_id`, fonte e data, punteggi, stato: da valutare, scelta, scartata, non disturbare; `company_id` quando diventa azienda). Le ricerche e le analisi le fa il **worker** (una ricerca per volta per attività), non la pagina. Parte nuova `prospecting` in `accounts.modules`, accesa solo da `/pannello` (scelta 1A); permessi area nuova `prospecting` in tutti e tre i posti.

## Global Constraints

Valgono tutti quelli delle tappe 1–16. In più:

- **Il CRM non contatta nessuno da solo.** Nessun invio automatico, nessuna email di massa verso attività trovate; le campagne e le automazioni non possono usare chi è solo in "Trova clienti".
- **Fonte e data su ogni dato.** Ogni campo dice da dove viene (OpenStreetMap, Google, sito dell'attività) e quando è stato letto. OpenStreetMap: attribuzione ODbL in pagina e nell'Excel.
- **Regole di Google (scelta 2B).** Chiave `GOOGLE_PLACES_API_KEY` solo nel server; si chiedono solo i campi che servono; un contatore mensile ferma le ricerche Google prima della soglia gratuita (1.000 chiamate Enterprise al mese, verificata il 2026-12-07: poi circa 35 $ ogni 1.000), così il costo resta zero; il `place_id` si tiene, gli altri dati presi solo da Google si rileggono o si cancellano dopo 30 giorni. Senza chiave lo strumento funziona solo con OpenStreetMap.
- **Educati con i siti e i servizi degli altri.** Overpass con pause e un solo invio per volta; analisi dei siti con le regole della tappa 15 (`safe-fetch.ts`, `robots.txt`, tetti di pagine e tempo).
- **Pochi dati personali.** Solo dati dell'attività: nome, settore, indirizzo, telefono e sito pubblici, profili social, voti di Google. Niente nomi di titolari, niente testo delle pagine. Le email seguono la scelta 5.
- **"Non disturbare" è per sempre.** Un'attività segnata così non torna nelle ricerche successive (si tiene solo l'identificativo della fonte e del telefono, cifrato con hash).
- **Pulizia a 12 mesi (scelta 8B).** Le attività trovate e quelle diventate aziende ma mai clienti si cancellano da sole dopo 12 mesi, con un avviso una settimana prima; restano solo gli hash di "Non disturbare".

## Task

### Task 1: Le fondamenta

- Tabelle, RLS, permessi (area `prospecting`: solo Titolare e Responsabile), parte `prospecting` accendibile dal pannello, trigger `log_support_write`, collegamenti della tappa 10.
- Porto in TypeScript la parte pura dello strumento del sito (`lib.mjs`: settori, query Overpass, doppioni, siti solo social, priorità), con le sue prove.
- Elenco dei settori più ricco (anche studi professionali, negozi per tipo, turismo), ognuno con i filtri OpenStreetMap e la parola per Google.

### Task 2: La ricerca in tutta Italia

- Pagina **Trova clienti** (menu Vendite): settore (o parola libera), zona (comune, provincia, regione o "tutta Italia"), fonti.
- OpenStreetMap: una query per area amministrativa. Google: Text Search per comune (una provincia diventa più ricerche, una per comune, finché il contatore lo permette), con i campi che servono (nome, indirizzo, telefono, sito, voti, numero di recensioni, orari, foto sì/no, stato dell'attività).
- Unione dei risultati delle due fonti (stesso telefono, stesso sito o stesso nome vicino); attività chiuse escluse; "Non disturbare" e aziende già nel CRM segnate o escluse.
- La ricerca la fa il worker: la pagina mostra l'avanzamento e si può chiudere.

### Task 3: Presenza online: sito, social, Google

- **Sito (scelta 4B):** analisi completa della tappa 15 per ogni attività con un sito, in coda nel worker, con un tetto più basso di pagine per non durare ore; il punteggio arriva mentre si guarda l'elenco.
- **Social:** profili trovati sul sito, su OpenStreetMap e su Google (Facebook, Instagram, TikTok, LinkedIn, YouTube); "solo social" se il sito è una pagina Facebook o Instagram; il sito porta ai social sì/no. Non si legge quanto pubblicano (servirebbero le API di Meta).
- **Scheda Google:** completa sì/no (sito, orari, foto, telefono), voto e numero di recensioni.
- **Punteggio di presenza online** da 0 a 100 con sito, social e Google, e una riga "Cosa manca" in parole semplici (testi fissi, mai dall'IA).

### Task 4: Da valutare, scegliere, aggiungere (scelta 3A)

- Elenco "Da valutare" ordinato per bisogno (senza sito, solo social, punteggio basso), filtri per zona, settore, cosa manca, punteggio, voto Google; mappa.
- Per ognuna: **Aggiungi** (diventa azienda in fase lead, etichette `Trova clienti` e `Da contattare`, con fonte e data nella cronologia, analisi SEO collegata al riquadro Sito), **Scarta**, **Non disturbare**; anche a gruppi.
- Link "Apri su Google Maps" e "Apri il sito" per controllare a mano.

### Task 5: Giro delle visite (scelta 6A)

- Dalle aziende "Da contattare": scegli un giorno e le attività, il CRM le mette in ordine per zona sulla mappa (OpenStreetMap, senza costi) con il percorso a tappe aperto in Google Maps.
- Pagina per il telefono: per ogni tappa indirizzo, telefono, cosa manca, foglio da mostrare, esito con un tocco (interessato, ripassare, no grazie = Non disturbare) che crea attività e promemoria.

### Task 6: Primo contatto (secondo la scelta 5)

- Per ogni azienda: **telefono** con la casella "controllato nel Registro delle opposizioni" e la data; esito della chiamata; promemoria per richiamare.
- **Email:** si costruisce secondo la risposta di Simone alla scelta 5 (vedi sotto). In ogni caso: niente invio di massa, niente PEC, e "Non disturbare" blocca ogni contatto.
- Copioni pronti (telefono, visita, risposta a chi ha detto sì) con i dati dell'attività già inseriti.

### Task 7: Il foglio da mostrare (scelta 7A)

- PDF di una pagina "Come va la tua presenza online": punteggio, i 3 problemi più importanti di sito, social e Google, cosa si guadagna a sistemarli, logo e contatti di Simone. Per chi non ha un sito: cosa sta perdendo.
- Si scarica o si mostra dal telefono durante la visita.

### Task 8: Numeri, pulizia, chiusura

- Fonte **Trova clienti** nei report e modello pronto: trovate, scelte, contattate, interessate, preventivi e vinte, per settore e zona.
- Pulizia a 12 mesi (scelta 8B) e rilettura dei dati Google a 30 giorni nel worker.
- Guida `docs/guida/trova-clienti.md` (in `sections.ts` e `next.config.ts`), voce in `docs/da-attivare.md` (chiave Google Places gratuita, limiti), Ctrl+K.
- Prove: unit (settori, query, unione delle fonti, punteggio, ordine del giro, pulizia), integrazione (worker, contatore Google, RLS, Non disturbare), e2e (ricerca con fonti finte, aggiungi, giro, esito), `a11y` a 0. Aggiornare `PROGETTO.md`, `STATO.md`, `CLAUDE.md`; aprire la PR.

## Scelte

Confermate il 2026-12-07: **1A** solo Simone (parte accesa dal pannello, apribile ai clienti più avanti), **2B** OpenStreetMap e Google Places, **3A** lista "Da valutare" separata, **4B** analisi completa per tutti, **6A** mappa e giro, **7A** foglio PDF, **8B** cancellazione automatica a 12 mesi con avviso.

**Scelta 5 — primo contatto (in attesa).** Simone ha chiesto 5C, soprattutto email, per lavorare in tutta Italia. Il Garante vieta le email promozionali senza consenso anche agli indirizzi pubblici delle aziende e alle PEC (art. 130 Codice privacy; multa di 20.000 € a una microimpresa nel 2021; ammonimento del 17 aprile 2026 per indirizzi presi online). Opzioni chieste a Simone:
- **A (consigliata)** Telefono come primo contatto; il CRM mostra anche le email trovate, da usare solo dopo un sì o con chi ti ha cercato.
- **B** Email a freddo scritte a mano una per una; il rischio resta di Simone.
- **C** Tutto il resto ora; le email a freddo solo dopo un parere legale.

Da verificare prima del Task 6: costo annuo e iscrizione al Registro delle opposizioni per chi chiama in proprio (le tariffe 2026 sono quelle del DM 20 dicembre 2024, prorogate).
